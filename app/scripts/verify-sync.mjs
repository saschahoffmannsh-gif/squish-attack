#!/usr/bin/env node
// Prüft nach `npx cap sync ios`, dass ios/App/App/public wirklich der frische www-Stand ist.
// Ohne diesen Schritt kann Xcode eine alte public-Kopie bauen (stale build).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function verifySync({ app = APP, log = console.log } = {}) {
  const www = join(app, 'www', 'game');
  const pub = join(app, 'ios', 'App', 'App', 'public', 'game');
  const errors = [];
  const need = (p, what) => { if (!existsSync(p)) errors.push(`fehlt: ${what}`); };
  need(join(www, 'build.txt'), 'app/www/game/build.txt (build-web zuerst ausführen)');
  need(join(pub, 'build.txt'), 'ios/App/App/public/game/build.txt (npx cap sync ios hat nicht kopiert)');
  need(join(pub, 'index.html'), 'public/game/index.html');
  need(join(pub, 'app', 'native-boot.mjs'), 'public/game/app/native-boot.mjs');
  need(join(pub, 'app', 'app-build-id.mjs'), 'public/game/app/app-build-id.mjs');
  need(join(pub, 'fusion-worker-boot.mjs'), 'public/game/fusion-worker-boot.mjs');
  if (errors.length) return errors;
  const wwwBuild = readFileSync(join(www, 'build.txt'), 'utf8').trim();
  const pubBuild = readFileSync(join(pub, 'build.txt'), 'utf8').trim();
  if (wwwBuild !== pubBuild) errors.push(`build.txt weicht ab: www=${wwwBuild} public=${pubBuild}`);
  const html = readFileSync(join(pub, 'index.html'), 'utf8');
  if (!html.includes('data-app-no-fullscreen')) errors.push('public/game/index.html ohne Fullscreen-Sperre (alte Kopie?)');
  if (!html.includes('data-app-shell')) errors.push('public/game/index.html ohne data-app-shell');
  const id = readFileSync(join(pub, 'app', 'app-build-id.mjs'), 'utf8');
  if (id.includes('__APP_COMMIT__')) errors.push('app-build-id.mjs enthält noch __APP_COMMIT__ (build-web hat nicht gestempelt)');
  if (!id.includes('1.0.3-diag')) errors.push('app-build-id.mjs ohne Marke 1.0.3-diag (alte public?)');
  if (!errors.length) log(`sync ok: public entspricht www (${pubBuild}, ${id.match(/APP_COMMIT = '([^']+)'/)?.[1] || '?'})`);
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = verifySync();
  if (errors.length) {
    console.error('npm run sync unvollständig:\n- ' + errors.join('\n- '));
    console.error('Bitte den Befehl nicht überspringen. Ohne frisches public baut Xcode alten Code.');
    process.exit(1);
  }
}
