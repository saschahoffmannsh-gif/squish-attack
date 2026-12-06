// Diagnose-Schalter der nativen App (localStorage). Im Web immer die Defaults
// (alles aus = normales Spiel). Die App liest sie beim Start und live.
export const DIAG_KEY='squish-diag-v1';
export const DIAG_DEFAULTS=Object.freeze({
  board3dOff:false,
  pixelRatio1:false,
  shadowsOff:false,
  msaaOff:false,
  particlesOff:false,
  fusionOff:false,
  backdropOff:false,
  hapticsOff:false,
  audioOff:false,
  adsOff:false,
  fpsCap60:false,
});

const isApp=()=>typeof document!=='undefined'&&(!!document.documentElement?.hasAttribute?.('data-app-shell')
  ||(typeof location!=='undefined'&&location.protocol==='capacitor:'));

export function readDiag(){
  if(!isApp())return {...DIAG_DEFAULTS};
  try{
    const raw=JSON.parse(globalThis.localStorage?.getItem(DIAG_KEY)||'{}')||{};
    return {...DIAG_DEFAULTS,...raw};
  }catch{return {...DIAG_DEFAULTS};}
}

export function writeDiag(partial={}){
  const next={...readDiag(),...partial};
  try{globalThis.localStorage?.setItem(DIAG_KEY,JSON.stringify(next));}catch{}
  try{globalThis.dispatchEvent(new CustomEvent('squish-diag',{detail:next}));}catch{}
  return next;
}

export function onDiagChange(fn){
  if(typeof window==='undefined')return ()=>{};
  const h=ev=>fn(ev.detail||readDiag());
  window.addEventListener('squish-diag',h);
  return ()=>window.removeEventListener('squish-diag',h);
}

export function needsReload(before,after){
  return !!before.msaaOff!==!!after.msaaOff||!!before.adsOff!==!!after.adsOff||!!before.fusionOff!==!!after.fusionOff;
}
