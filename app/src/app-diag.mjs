// Diagnose-Overlay der App (nicht im Web). Öffnen: Build-Zeile fünfmal tippen.
import { APP_LABEL } from './app-build-id.mjs?v=__BUILD__';
import { readDiag, writeDiag, needsReload, DIAG_DEFAULTS } from '../diag-flags.mjs?v=__BUILD__';

const TOGGLES = [
  ['board3dOff', '3D-Brett aus', 'Kein 2-D-Fallback: das Spielfeld wird ausgeblendet. Live.'],
  ['pixelRatio1', 'Pixeldichte 1×', 'Statt 2×. Etwas unschärfer, viel weniger GPU. Live.'],
  ['shadowsOff', 'Schatten aus', 'Live.'],
  ['msaaOff', 'MSAA aus', 'Braucht Neustart.'],
  ['particlesOff', 'Partikel aus', 'Pop-/Flug-Effekte. Live.'],
  ['fusionOff', 'Fusion aus (kurze Merge)', 'Braucht Neustart.'],
  ['fpsCap60', 'Max. 60 FPS', 'Gegen 120 Hz ProMotion. Live.'],
  ['backdropOff', 'backdrop-filter aus', 'Live.'],
  ['hapticsOff', 'Haptik aus', 'Keine Bridge-Calls zur Taptic Engine. Live.'],
  ['audioOff', 'Audio aus', 'Kein WebAudio, keine decodeAudioData. Live.'],
  ['adsOff', 'AdMob/UMP nicht starten', 'Braucht Neustart.'],
];

function $(id, page) { return page.getElementById(id); }

export function stampBuildLabel(page = document) {
  for (const id of ['settings-build', 'home-build']) {
    const el = $(id, page);
    if (el) el.textContent = APP_LABEL;
  }
}

function installTapHook(page) {
  const seen = new Set();
  const hook = el => {
    if (!el || seen.has(el)) return;
    seen.add(el);
    let taps = [];
    el.addEventListener('click', ev => {
      ev.preventDefault();
      const now = performance.now();
      taps = taps.filter(t => now - t < 2000);
      taps.push(now);
      if (taps.length >= 5) { taps = []; openOverlay(page); }
    });
  };
  hook($('settings-build', page));
  hook($('home-build', page));
  const mo = new MutationObserver(() => {
    hook($('settings-build', page));
    hook($('home-build', page));
    stampBuildLabel(page);
  });
  mo.observe(page.documentElement, { childList: true, subtree: true, characterData: true });
}

function metrics() {
  const g = globalThis.SquishNative?.keepAwakeStats || {};
  const fusion = globalThis.SquishGame?.fusion || {};
  return { keep: g, fusion };
}

export function installAppDiag(page = document) {
  stampBuildLabel(page);
  installTapHook(page);
  applyChrome(readDiag(), page);
  startHud(page);
}

function applyChrome(d, page = document) {
  page.documentElement.classList.toggle('diag-noblur', !!d.backdropOff);
  page.documentElement.classList.toggle('diag-no3d', !!d.board3dOff);
}

function openOverlay(page = document) {
  if ($('squish-app-diag', page)) { $('squish-app-diag', page).hidden = false; return; }
  const root = page.createElement('div');
  root.id = 'squish-app-diag';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Performance-Diagnose');
  Object.assign(root.style, {
    position: 'fixed', left: '8px', right: '8px', top: 'max(8px, env(safe-area-inset-top))',
    zIndex: '2147483646', maxHeight: '86vh', overflow: 'auto',
    background: 'rgba(8,8,12,.94)', color: '#f2f4ff',
    font: '13px/1.35 ui-sans-serif,system-ui,sans-serif',
    borderRadius: '12px', padding: '12px 12px 14px',
    boxShadow: '0 8px 28px #000a', WebkitOverflowScrolling: 'touch',
  });
  const title = page.createElement('div');
  title.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 8px;';
  title.innerHTML = `<strong style="font:700 14px/1.2 ui-sans-serif,system-ui">Diagnose</strong>`;
  const close = page.createElement('button');
  close.type = 'button'; close.textContent = 'Schließen';
  close.style.cssText = 'background:#2a2d55;color:#fff;border:0;border-radius:8px;padding:6px 10px;font:600 13px/1 ui-sans-serif,system-ui';
  close.addEventListener('click', () => { root.hidden = true; });
  title.append(close);
  const ver = page.createElement('p');
  ver.style.cssText = 'margin:0 0 8px;color:#ffd25a;font:600 12px/1.3 ui-monospace,Menlo,monospace';
  ver.textContent = APP_LABEL;
  const live = page.createElement('pre');
  live.id = 'squish-app-diag-live';
  live.style.cssText = 'margin:0 0 10px;padding:8px;background:#0006;border-radius:8px;font:12px/1.35 ui-monospace,Menlo,monospace;white-space:pre-wrap';
  const list = page.createElement('div');
  let current = readDiag();
  const reloadNote = page.createElement('p');
  reloadNote.style.cssText = 'margin:8px 0 0;color:#ffb14d;font:600 12px/1.3 ui-sans-serif,system-ui;display:none';
  const reloadBtn = page.createElement('button');
  reloadBtn.type = 'button'; reloadBtn.textContent = 'App neu laden';
  reloadBtn.style.cssText = 'display:none;margin-top:8px;width:100%;background:#c45a12;color:#fff;border:0;border-radius:8px;padding:10px;font:700 14px/1 ui-sans-serif,system-ui';
  reloadBtn.addEventListener('click', () => location.reload());
  function refreshReload(start) {
    const need = needsReload(start, current);
    reloadNote.style.display = need ? 'block' : 'none';
    reloadBtn.style.display = need ? 'block' : 'none';
    reloadNote.textContent = need ? 'MSAA, Werbung oder Fusion gelten erst nach einem Neustart.' : '';
  }
  const start = { ...current };
  for (const [key, label, hint] of TOGGLES) {
    const row = page.createElement('label');
    row.style.cssText = 'display:flex;gap:8px;align-items:flex-start;margin:0 0 8px;';
    const box = page.createElement('input');
    box.type = 'checkbox'; box.checked = !!current[key];
    box.style.marginTop = '2px';
    const wrap = page.createElement('span');
    wrap.innerHTML = `<b>${label}</b><br><span style="color:#b8bdd8;font-weight:400">${hint}</span>`;
    box.addEventListener('change', () => {
      current = writeDiag({ [key]: box.checked });
      applyChrome(current, page);
      refreshReload(start);
    });
    row.append(box, wrap);
    list.append(row);
  }
  const reset = page.createElement('button');
  reset.type = 'button'; reset.textContent = 'Alle aus (normales Spiel)';
  reset.style.cssText = 'width:100%;margin-top:4px;background:#2a2d55;color:#fff;border:0;border-radius:8px;padding:10px;font:600 13px/1 ui-sans-serif,system-ui';
  reset.addEventListener('click', () => {
    current = writeDiag({ ...DIAG_DEFAULTS });
    applyChrome(current, page);
    for (const input of list.querySelectorAll('input')) {
      const key = TOGGLES[[...list.children].indexOf(input.closest('label'))][0];
      input.checked = !!current[key];
    }
    refreshReload(start);
  });
  const how = page.createElement('p');
  how.style.cssText = 'margin:10px 0 0;color:#9aa0c0;font:12px/1.35 ui-sans-serif,system-ui';
  how.textContent = 'Reihenfolge: zuerst 3D aus (verschwindet der Ruckler, ist es der Renderer). Dann 1×, Schatten, MSAA, Partikel, Fusion, 60 FPS, Blur, Haptik, Audio, Werbung. Standard = alles aus.';
  root.append(title, ver, live, list, reset, reloadNote, reloadBtn, how);
  page.body.append(root);
  refreshReload(start);
}

// Cheap HUD: rAF + Long-Task / long frames. Independent of the WebGL loop.
function startHud(page) {
  let frames = 0, last = performance.now(), lastTs = last, fps = 0, frameMs = 0, worst = 0, longFrames = 0, longTasks = 0;
  const resetEvery = 4000;
  let windowStart = last;
  try {
    const po = new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (e.duration >= 50) longTasks++;
    });
    po.observe({ type: 'longtask', buffered: true });
  } catch { /* Safari / WKWebView: often unsupported */ }
  function onFrame(now) {
    requestAnimationFrame(onFrame);
    const dt = now - lastTs; lastTs = now;
    frameMs = dt; frames++;
    if (dt >= 50) longFrames++;
    if (dt > worst) worst = dt;
    if (now - last >= 500) {
      fps = Math.round(frames * 1000 / (now - last));
      frames = 0; last = now;
    }
    if (now - windowStart >= resetEvery) { worst = 0; windowStart = now; }
    const el = $('squish-app-diag-live', page);
    if (!el || el.closest('#squish-app-diag')?.hidden) return;
    const { keep, fusion } = metrics();
    el.textContent = [
      `FPS ${fps}   Frame ${frameMs.toFixed(0)} ms   Worst ${worst.toFixed(0)} ms`,
      `Lange Frames (≥50 ms): ${longFrames}   Long-Tasks: ${longTasks || 'n/a'}`,
      `KeepAwake Calls ${keep.calls ?? 0} (an ${keep.awake ?? 0} / aus ${keep.sleep ?? 0}, übersprungen ${keep.skipped ?? 0}) ${keep.last || ''}`,
      `Fusion ${fusion.worker === false ? 'INLINE (Hauptthread!)' : fusion.worker ? 'Worker' : '–'}  mesh ${fusion.meshMs ?? '–'} ms  tables ${fusion.tablesReady ?? '–'}`,
    ].join('\n');
  }
  requestAnimationFrame(onFrame);
}

export const __diag = { openOverlay, applyChrome, stampBuildLabel };
