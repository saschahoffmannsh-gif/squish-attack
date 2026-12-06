import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { verifySync } from '../scripts/verify-sync.mjs';

test('verifySync beanstandet fehlendes oder ungestempeltes public', () => {
  const app = mkdtempSync(join(tmpdir(), 'sq-sync-'));
  try {
    const missing = verifySync({ app, log: () => {} });
    assert.ok(missing.some(e => /build\.txt/.test(e)));
    const www = join(app, 'www', 'game');
    const pub = join(app, 'ios', 'App', 'App', 'public', 'game');
    for (const d of [www, pub, join(pub, 'app')]) mkdirSync(d, { recursive: true });
    writeFileSync(join(www, 'build.txt'), 'launch-44\n');
    writeFileSync(join(pub, 'build.txt'), 'launch-43\n');
    writeFileSync(join(pub, 'index.html'), '<html data-app-shell="ios"><script data-app-no-fullscreen></script></html>');
    writeFileSync(join(pub, 'app', 'native-boot.mjs'), '// boot');
    writeFileSync(join(pub, 'app', 'app-build-id.mjs'), "export const APP_MARK = '1.0.3-diag';\nexport const APP_COMMIT = 'abc1234';\n");
    writeFileSync(join(pub, 'fusion-worker-boot.mjs'), '// worker');
    const mismatch = verifySync({ app, log: () => {} });
    assert.ok(mismatch.some(e => /weicht ab/.test(e)), mismatch.join('; '));
    writeFileSync(join(pub, 'build.txt'), 'launch-44\n');
    assert.deepEqual(verifySync({ app, log: () => {} }), []);
  } finally { rmSync(app, { recursive: true, force: true }); }
});
