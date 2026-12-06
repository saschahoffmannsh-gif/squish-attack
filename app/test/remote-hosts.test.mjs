import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ALLOW = [
  'tzkgqwvldlfbswdvyqgy.supabase.co', // Cloud-Stand / Duell (kein Asset)
  'spoostudio.de',                     // Datenschutz / Support, nur nach Tipp
  'www.w3.org',
  'www.apple.com',
  'creativecommons.org',
  'freesound.org',
  'github.com',
  'scripts.sil.org',
];
const SKIP = new Set(['node_modules', '.git', 'www', 'public', 'original-gel-models.js', 'squish-graphics.js']);

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.(html|mjs|js|css|webmanifest)$/.test(name)) acc.push(p);
  }
  return acc;
}

test('Spiel- und App-Code laden keine Fonts, CDNs oder Assets aus dem Netz', () => {
  const files = [...walk(join(ROOT, 'game')), ...walk(join(ROOT, 'app', 'src'))];
  const hits = [];
  const re = /https?:\/\/[A-Za-z0-9._:-]+/g;
  for (const p of files) {
    const text = readFileSync(p, 'utf8');
    for (const m of text.match(re) || []) {
      const host = m.replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
      if (ALLOW.some(a => host === a || host.endsWith('.' + a))) continue;
      hits.push(`${relative(ROOT, p)}: ${m}`);
    }
  }
  assert.deepEqual(hits, []);
});
