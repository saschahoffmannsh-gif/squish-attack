// Start der App-Hülle (nur im App-Build, eingesetzt von app/scripts/build-web.mjs statt loading-screen.mjs).
// 1. Spieler-Token aus dem iOS-Schlüsselbund zurückholen (vor dem Spiel, max. ~1,5 s)
// 2. das unveränderte Spiel starten (loading-screen.mjs)
// 3. Werbung (AdMob: UMP beim Start; ATT launch-32 erst nach dem ersten gelösten Level mit Vorfrage) und
//    StoreKit-Käufe an die vorhandenen Spiel-Schnittstellen hängen
// Alles lokal im App-Paket, kein Code aus dem Netz. Im Browser (ohne Capacitor) startet nur das Spiel.
import { APP_CONFIG, resolveAdMob } from './app-config.mjs?v=__BUILD__';
import { disableNativeFullscreen } from './disable-fullscreen.mjs?v=__BUILD__';
import { APP_LABEL, APP_MARK, APP_COMMIT } from './app-build-id.mjs?v=__BUILD__';
import { installAppDiag, stampBuildLabel } from './app-diag.mjs?v=__BUILD__';
import { readDiag } from '../diag-flags.mjs?v=__BUILD__';
import { restoreToken, persistToken } from './token-keychain.mjs?v=__BUILD__';
import { setupConsent, createAdMobAdapter } from './admob-adapter.mjs?v=__BUILD__';
import { createStoreKitAdapter, createAdFreeAdapter } from './store-adapter.mjs?v=__BUILD__';
import { createAttFlow } from './att-prompt.mjs?v=__BUILD__';

const BUILD = '__BUILD__';
const cap = globalThis.Capacitor;
const isNative = !!cap?.isNativePlatform?.();
globalThis.SquishAppBuild = { label: APP_LABEL, mark: APP_MARK, commit: APP_COMMIT, build: BUILD };
// Vor dem Spiel: Fullscreen-API im WKWebView abschalten (Banner, Touch-Verzögerung, Ruckler).
if (isNative || document.documentElement?.hasAttribute?.('data-app-shell')) disableNativeFullscreen();
// MSAA nur über getContext-Attribute, daher vor dem Spiel an den Canvas hängen (Neustart nötig).
const earlyDiag = readDiag();
if (earlyDiag.msaaOff && typeof HTMLCanvasElement !== 'undefined') {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
      attrs = Object.assign({}, attrs || {}, { antialias: false });
    }
    return orig.call(this, type, attrs);
  };
}
const plugin = name => (isNative && cap.isPluginAvailable?.(name)) ? (cap.Plugins?.[name] || cap.registerPlugin(name)) : null;
const log = (what, e) => console.warn('[app]', what, e?.message || e || '');
const status = { build: BUILD, native: isNative, token: null, ads: null, store: null, adFree: null, errors: [] };
globalThis.SquishApp = status;

async function boot() {
  const secure = plugin('SecureStoragePlugin');
  const key = APP_CONFIG.keychainKey;
  try { status.token = (await restoreToken({ secure, key })).source; } catch (e) { log('keychain', e); }

  await import(`../loading-screen.mjs?v=${BUILD}`);
  stampBuildLabel();
  installAppDiag();
  if (!isNative) return;

  // Ein neuer Token entsteht erst, wenn das Spiel ihn braucht → später nachtragen, und bei jeder App-Pause.
  let last = null;
  const persist = async () => { last = await persistToken({ secure, key, last }); };
  setTimeout(persist, 3000); setTimeout(persist, 30000);
  plugin('App')?.addListener?.('pause', () => void persist());

  const [ads, shop, adFreeMod] = await Promise.all([
    import(`../native-ads.mjs?v=${BUILD}`),
    import(`../shop.mjs?v=${BUILD}`),
    import(`../ad-free.mjs?v=${BUILD}`),
  ]);

  const AdMob = readDiag().adsOff ? null : plugin('AdMob');
  if (AdMob) {
    // launch-32: beim Start nur die UMP-Einwilligung – ATT kommt später (createAttFlow).
    const admob = resolveAdMob();
    const ready = setupConsent(AdMob, { askTracking: false, testing: admob.testing, log })
      .then(s => { status.ads = s; return s; });
    if (admob.askTracking) {
      const lang = () => { try { const v = localStorage.getItem('squish-lang-v1') || navigator.language || 'de'; return String(v).toLowerCase().startsWith('de') ? 'de' : 'en'; } catch { return 'de'; } };
      status.att = createAttFlow({ AdMob, ready, lang, log }).stats;
    }
    ads.registerNativeAds(createAdMobAdapter({ AdMob, ids: admob, testing: admob.testing, ready, log }));
    // Einstellungen → „Werbe-Einwilligung ändern“ kann das aufrufen (Pflicht, wenn UMP es verlangt).
    status.showPrivacyOptions = () => AdMob.showPrivacyOptionsForm().catch(e => log('privacy options', e));
    ready.then(s => { if (s.privacyOptions) addPrivacyButton(status.showPrivacyOptions); }).catch(() => {});
  }

  // 1.0: kein IAP — StoreKit nicht anmelden, solange Shop und Werbefrei aus sind.
  const iapOn = adFreeMod.isAdFreeOfferEnabled() || shop.SHOP_CONFIG.enabled;
  const NativePurchases = iapOn ? plugin('NativePurchases') : null;
  if (NativePurchases) {
    const store = createStoreKitAdapter({ NativePurchases, prefix: APP_CONFIG.store.productPrefix, log });
    shop.registerNativeStore(store);
    status.store = 'storekit';
    // Preise aus dem App Store holen (auch wenn der Shop noch ausgeblendet ist: SHOP_CONFIG.enabled=false)
    store.products(shop.shopProducts({ ...shop.SHOP_CONFIG })).then(m => shop.setNativePrices(m)).catch(e => log('prices', e));
    // Test in Xcode mit Squish.storekit, ohne den Shop einzuschalten (Safari → Entwickler → Web-Inspektor):
    //   await SquishApp.testPurchase('rocket-1')   → StoreKit-Kaufdialog, Ergebnis {ok, items, transactionId}
    status.testPurchase = id => shop.purchase(id, { config: { ...shop.SHOP_CONFIG, enabled: true } });

    const adFree = createAdFreeAdapter({
      NativePurchases,
      productId: APP_CONFIG.store.adFreeProductId,
      log,
    });
    adFreeMod.registerAdFree(adFree);
    status.adFree = () => adFree.isAdFree();
    // Testhilfen (StoreKit-Konfiguration Squish.storekit):
    //   await SquishApp.testAdFreePurchase()  → Kaufdialog für squish.adfree
    //   await SquishApp.testAdFreeRestore()   → restorePurchases + Entitlement
    status.testAdFreePurchase = () => adFreeMod.purchaseAdFree();
    status.testAdFreeRestore = () => adFreeMod.restoreAdFree();
    adFree.refresh()
      .then(() => adFreeMod.emitAdFreeChange())
      .catch(e => log('adfree refresh', e));
    adFree.loadPrice()
      .then(() => adFreeMod.emitAdFreeChange())
      .catch(e => log('adfree price', e));
  }
}

// Einstellungen: „Werbe-Einwilligung ändern“ (Google UMP verlangt den Einstieg, wenn privacyOptions REQUIRED ist).
function addPrivacyButton(onClick) {
  const build = document.getElementById('settings-build');
  if (!build || document.getElementById('ad-privacy')) return;
  const b = document.createElement('button');
  b.type = 'button'; b.id = 'ad-privacy'; b.className = 'setting-toggle setting-stats';
  const label = document.createElement('span'); label.className = 'setting-label';
  label.setAttribute('data-i18n', 'settings.privacyOptions');
  const de = (document.documentElement.lang || localStorage.getItem('squish-lang-v1') || '').toLowerCase().startsWith('de');
  label.textContent = de ? 'Werbe-Einwilligung ändern' : 'Change ad consent';
  b.append(label); b.addEventListener('click', () => void onClick());
  build.before(b);
}

boot().catch(e => { status.errors.push(String(e?.message || e)); log('boot', e); });
