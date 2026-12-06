import test from 'node:test';
import assert from 'node:assert/strict';
import {readDiag,writeDiag,DIAG_DEFAULTS,needsReload} from '../game/diag-flags.mjs';
import {keepAwake,keepAwakeStats} from '../game/native.mjs';

test('readDiag ist im Node/Web ohne App-Shell das normale Spiel', () => {
  assert.deepEqual(readDiag(), {...DIAG_DEFAULTS});
  assert.equal(needsReload({msaaOff:false,adsOff:false,fusionOff:false},{msaaOff:true,adsOff:false,fusionOff:false}), true);
  assert.equal(needsReload({msaaOff:false,adsOff:false,fusionOff:false},{shadowsOff:true,msaaOff:false,adsOff:false,fusionOff:false}), false);
});

test('KeepAwake ruft die Brücke nicht doppelt mit demselben Zustand', () => {
  const start=keepAwakeStats.calls, skipped=keepAwakeStats.skipped;
  keepAwake(true);
  keepAwake(true);
  keepAwake(false);
  keepAwake(false);
  assert.equal(keepAwakeStats.calls, start+2);
  assert.ok(keepAwakeStats.skipped>=skipped+2);
});
