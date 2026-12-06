import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { patchIndexHtml, auditBundle, build, ROOT_INDEX, FULLSCREEN_STUB_SCRIPT } from '../scripts/build-web.mjs';
import { disableNativeFullscreen } from '../src/disable-fullscreen.mjs';
import { storeProductId } from '../src/app-config.mjs';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(APP, p), 'utf8');

test('capacitor.config.json: Platzhalter-App-ID, lokales webDir, kein server.url (Richtlinie 2.5.2)', () => {
  const c = JSON.parse(read('capacitor.config.json'));
  assert.equal(c.appId, 'de.hoffmann.squishattack');
  assert.equal(c.webDir, 'www');
  assert.equal(c.server?.url, undefined);
  assert.equal(c.ios.scrollEnabled, false);
  assert.equal(c.ios.contentInset, 'never');
  assert.equal(c.loggingBehavior, 'production');
});
test('Info.plist: nur Hochformat, AdMob-App-ID aus xcconfig, ATT-Text, SKAdNetwork', () => {
  const p = read('ios/App/App/Info.plist');
  const orient = p.match(/<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/)[1];
  assert.deepEqual([...orient.matchAll(/<string>(.*?)<\/string>/g)].map(m => m[1]), ['UIInterfaceOrientationPortrait']);
  assert.ok(!p.includes('UISupportedInterfaceOrientations~ipad'));
  assert.match(p, /<key>CFBundleDisplayName<\/key>\s*<string>Squish Attack<\/string>/);
  assert.match(p, /<key>CFBundleName<\/key>\s*<string>Squish Attack<\/string>/);
  assert.match(p, /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
  assert.match(p, /<key>GADApplicationIdentifier<\/key>\s*<string>\$\(ADMOB_APP_ID\)<\/string>/);
  assert.match(read('ios/debug.xcconfig'), /ADMOB_APP_ID = ca-app-pub-3940256099942544~1458002511/);
  assert.match(read('ios/release.xcconfig'), /ADMOB_APP_ID = ca-app-pub-3147947530766307~6450785208/);
  const x = read('ios/App/App.xcodeproj/project.pbxproj');
  assert.match(x, /release\.xcconfig/);
  assert.match(x, /Set AdMob debug\/release IDs/);
  assert.match(p, /<key>NSUserTrackingUsageDescription<\/key>/);
  assert.ok((p.match(/\.skadnetwork</g) || []).length >= 40);
  assert.match(p, /cstr6suwn9\.skadnetwork/);
  for (const l of ['de', 'en']) assert.match(read(`ios/App/App/${l}.lproj/InfoPlist.strings`), /"NSUserTrackingUsageDescription" = ".+";/);
});
test('Xcode-Projekt: nur iPhone, Bundle-ID, Sprachen, Privacy Manifest, StoreKit-Schema', () => {
  const x = read('ios/App/App.xcodeproj/project.pbxproj');
  assert.ok(!/TARGETED_DEVICE_FAMILY = "1,2"/.test(x));
  assert.equal((x.match(/TARGETED_DEVICE_FAMILY = 1;/g) || []).length, 2);
  assert.equal((x.match(/PRODUCT_BUNDLE_IDENTIFIER = de\.hoffmann\.squishattack;/g) || []).length, 2);
  assert.match(x, /PrivacyInfo\.xcprivacy in Resources/);
  assert.match(x, /InfoPlist\.strings in Resources/);
  assert.ok(!x.includes('undefined'));
  assert.match(read('ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme'), /StoreKitConfigurationFileReference[\s\S]*Squish\.storekit/);
});
test('Squish.storekit enthält die Shop-Verbrauchsgüter plus Werbefrei als Nicht-Verbrauch', async () => {
  const { shopProducts } = await import('../../game/shop.mjs');
  const { APP_CONFIG } = await import('../src/app-config.mjs');
  const sk = JSON.parse(read('ios/App/App/Squish.storekit'));
  const shopIds = shopProducts().map(p => storeProductId(p.id)).sort();
  const consumables = sk.products.filter(p => p.type === 'Consumable').map(p => p.productID).sort();
  assert.deepEqual(consumables, shopIds);
  const adFree = sk.products.find(p => p.productID === APP_CONFIG.store.adFreeProductId);
  assert.ok(adFree, 'squish.adfree fehlt in Squish.storekit');
  assert.equal(adFree.type, 'NonConsumable');
  assert.equal(adFree.displayPrice, '4.99');
});
test('App-Icon und Startbild: alle Dateien vorhanden', () => {
  const icon = JSON.parse(read('ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json'));
  for (const i of icon.images) if (i.filename) assert.ok(existsSync(join(APP, 'ios/App/App/Assets.xcassets/AppIcon.appiconset', i.filename)), i.filename);
  const splash = JSON.parse(read('ios/App/App/Assets.xcassets/Splash.imageset/Contents.json'));
  for (const i of splash.images) if (i.filename) assert.ok(existsSync(join(APP, 'ios/App/App/Assets.xcassets/Splash.imageset', i.filename)), i.filename);
});
test('index.html-Patch: Viewport ohne Zoom, native-boot statt loading-screen, app.css, kein Fullscreen', () => {
  const html = '<html lang="de"><head><meta name="viewport" content="width=device-width" /></head><body><script type="module" src="loading-screen.mjs?v=launch-9"></script></body></html>';
  const out = patchIndexHtml(html, 'launch-9');
  assert.match(out, /user-scalable=no/); assert.match(out, /viewport-fit=cover/);
  assert.match(out, /src="app\/native-boot\.mjs\?v=launch-9"/);
  assert.ok(!out.includes('loading-screen.mjs'));
  assert.match(out, /href="app\/app\.css\?v=launch-9"/);
  assert.match(out, /data-app-shell="ios"/);
  assert.match(out, /data-app-no-fullscreen/);
  assert.ok(out.includes(FULLSCREEN_STUB_SCRIPT));
  assert.match(out, /requestFullscreen/);
  assert.match(out, /webkitRequestFullscreen/);
  assert.ok(out.indexOf('data-app-no-fullscreen') < out.indexOf('native-boot.mjs'));
  assert.throws(() => patchIndexHtml(html, 'launch-10'), /loading-screen/);
  assert.match(ROOT_INDEX, /game\/index\.html/);
});
test('disableNativeFullscreen: requestFullscreen wird zum No-Op, Button versteckt, Enabled aus', () => {
  const button = { hidden: false };
  const page = {
    readyState: 'complete',
    documentElement: {},
    getElementById: (id) => id === 'fullscreen-toggle' ? button : null,
    addEventListener() {},
  };
  const ElementCtor = function () {};
  ElementCtor.prototype = { requestFullscreen: () => 'live', webkitRequestFullscreen: () => 'live' };
  const DocumentCtor = function () {};
  DocumentCtor.prototype = { fullscreenEnabled: true, webkitFullscreenEnabled: true };
  disableNativeFullscreen({ page, ElementCtor, DocumentCtor });
  assert.equal(page.fullscreenEnabled, false);
  assert.equal(page.webkitFullscreenEnabled, false);
  assert.equal(page.fullscreenElement, null);
  assert.equal(typeof page.documentElement.requestFullscreen, 'function');
  assert.equal(typeof ElementCtor.prototype.requestFullscreen, 'function');
  assert.notEqual(ElementCtor.prototype.requestFullscreen(), 'live');
  return Promise.resolve(ElementCtor.prototype.requestFullscreen()).then((v) => {
    assert.equal(v, undefined);
    assert.equal(button.hidden, true);
  });
});
test('native-boot und app.css: Fullscreen in der App aus, will-change an Steinen zurückgesetzt', () => {
  const boot = read('src/native-boot.mjs');
  assert.match(boot, /disableNativeFullscreen/);
  assert.match(boot, /disable-fullscreen\.mjs/);
  const css = read('src/app.css');
  assert.match(css, /#fullscreen-toggle/);
  assert.match(css, /will-change:\s*auto/);
});
test('Bundle-Prüfung findet Fremd-Code', () => {
  const d = mkdtempSync(join(tmpdir(), 'sq-'));
  try {
    build({ out: d, log: () => {} });
    assert.deepEqual(auditBundle(d), []);
    assert.ok(existsSync(join(d, 'game/app/native-boot.mjs')));
    assert.ok(!existsSync(join(d, 'lab')) && !existsSync(join(d, 'tests')) && !existsSync(join(d, 'sw.js')));
    const boot = readFileSync(join(d, 'game/app/native-boot.mjs'), 'utf8');
    assert.ok(!boot.includes('__BUILD__'));
    assert.ok(!/https?:\/\//.test(boot));
    const id = readFileSync(join(d, 'game/app/app-build-id.mjs'), 'utf8');
    assert.ok(!id.includes('__APP_COMMIT__'));
    assert.match(id, /APP_MARK = '1\.0\.4-diag'/);
    assert.match(id, /APP_COMMIT = '[0-9a-f]+'/);
    assert.match(readFileSync(join(d, 'game/index.html'), 'utf8'), /data-app-no-fullscreen/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test('npm run sync prüft nach cap sync, dass public dem www entspricht', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.scripts.sync, /verify-sync/);
  assert.ok(existsSync(join(APP, 'scripts/verify-sync.mjs')));
  assert.ok(existsSync(join(APP, 'src/app-diag.mjs')));
});
