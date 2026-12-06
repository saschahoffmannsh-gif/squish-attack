import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGameSound,burstOrder} from '../game/sound.mjs?v=test';

const SRC = readFileSync(new URL('../game/sound.mjs', import.meta.url), 'utf8');
const GAME = readFileSync(new URL('../game/game.mjs', import.meta.url), 'utf8');

test('iOS/Safari lädt Burst und Schieben als WAV, nicht als AAC', () => {
  assert.match(SRC, /export function burstOrder\(\)\{/);
  assert.match(SRC, /if\(ios\|\|safari\)return \['wav','m4a','mp3'\]/);
  assert.match(SRC, /cupOrder\(\)\{/);
  assert.match(SRC, /if\(ios\|\|safari\)return \['wav','m4a','mp3'\]/);
  assert.doesNotMatch(SRC, /new Audio\(/);
  assert.match(SRC, /ensureContext\(\)/);
  assert.match(SRC, /void decode\(\)/);
});

test('createGameSound dekodiert SFX einmal nach dem Laden und spielt über AudioBuffer', async () => {
  const decoded = [];
  const fetches = [];
  const ctx = {
    state: 'suspended',
    currentTime: 0,
    destination: {},
    createGain() { return {connect() {}, gain: {value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {}, value: 1}}; },
    createDynamicsCompressor() { return {threshold: {value: 0}, knee: {value: 0}, ratio: {value: 0}, attack: {value: 0}, release: {value: 0}, connect() {}}; },
    createBufferSource() { return {connect() {}, disconnect() {}, start() {}, stop() {}, buffer: null, loop: false, playbackRate: {value: 1}, onended: null}; },
    createStereoPanner() { return {connect() {}, disconnect() {}, pan: {setValueAtTime() {}}}; },
    decodeAudioData(buf) { decoded.push(buf?.byteLength || 0); return Promise.resolve({duration: .2, length: 10, sampleRate: 44100, numberOfChannels: 1}); },
    resume() { this.state = 'running'; return Promise.resolve(); },
    close() { return Promise.resolve(); },
  };
  const fetchAudio = async (url) => {
    fetches.push(String(url));
    return {ok: true, arrayBuffer: async () => new ArrayBuffer(32)};
  };
  const sound = createGameSound(null, {
    fetch: fetchAudio,
    audioContext: function Fake() { return ctx; },
    page: {hidden: false, addEventListener() {}, removeEventListener() {}},
    storage: {getItem: () => 'on', setItem() {}},
  });
  await new Promise(r => setTimeout(r, 40));
  assert.ok(fetches.length >= 5, `expected preload fetches, got ${fetches.length}`);
  assert.ok(decoded.length >= 1, 'decodeAudioData should run at boot, not only on first play');
  const before = decoded.length;
  ctx.state = 'running';
  sound.play('slide');
  assert.equal(decoded.length, before, 'play must reuse decoded buffers');
  sound.dispose();
});

test('Level-JSON und App-Start warten nicht auf den Cloud-Save', () => {
  assert.match(GAME, /void loadLevels\(\)\.catch/);
  assert.match(GAME, /appShell/);
  assert.match(GAME, /void restoreCloudSave\(\)/);
  assert.match(GAME, /signal: AbortSignal\.timeout\(8000\)/);
});
