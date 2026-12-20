#!/usr/bin/env node
// Verificación rápida de presentacion/recorrido-rober-orbitador.html sin navegador (solo Node ≥ 18).
//
// 1. Extrae el <script> inline y comprueba la sintaxis (atrapa, p. ej., `-x**2` sin paréntesis).
// 2. Carga los scripts locales que la página incluye antes (sdr-datos.js, graficos-sdr.js) y evalúa
//    en Node la parte pura del inline (todo lo anterior al marcador «interfaz») con un canvas falso.
// 3. Valida el esquema de cada bloque de los Labs (SCEN) y de las etapas SDR (SDR_STAGES[..].sdr):
//    campos, rótulos 3D y que cada `capitulos` apunte a un capítulo que existe en el panel SDR.
// 4. Dibuja cada diagrama en varios tamaños y tiempos y avisa si lanza o recibe NaN/Infinity.
// 5. Corre la simulación en vivo con varios controles.
// 6. Revisa que existan los archivos locales que citan las páginas (scripts, hojas, imágenes,
//    audio, registros) y que ningún enlace salga de presentacion/.
//
// Uso (desde la raíz del repo; sin argumento revisa presentacion/recorrido-rober-orbitador.html):
//   node .claude/skills/presentacion-rober-orbitador/scripts/verificar_animacion.mjs [ruta.html]
// Sale con código 1 si encuentra errores (las advertencias no cambian el código).

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

// Sin argumento usa presentacion/ del repo que contiene la skill, desde cualquier carpeta.
const raizRepo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../..');
const htmlPath = process.argv[2] ?? path.join(raizRepo, 'presentacion/recorrido-rober-orbitador.html');
const dir = path.dirname(htmlPath);
const html = fs.readFileSync(htmlPath, 'utf8');
const errors = [], warnings = [];

const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error('No se encontró <script> inline.'); process.exit(1); }
const js = m[1];

// 1. Sintaxis del script completo
try { new vm.Script(js, { filename: path.basename(htmlPath) }); }
catch (e) { console.error('ERROR de sintaxis:', e.message); process.exit(1); }

// 2. Scripts locales previos + parte pura (utilidades, simulación, DIAG, SCEN, SDR_STAGES)
const previos = [...html.slice(0, m.index).matchAll(/<script src="([^"]+)"><\/script>/g)]
  .map(x => x[1]).filter(s => !/^https?:/.test(s));
const cut = js.indexOf('/* ===================== interfaz');
if (cut < 0) { console.error('No se encontró el marcador "interfaz": ¿cambió la estructura?'); process.exit(1); }
const pure = js.slice(0, cut) + "\n;globalThis.__out={DIAG,SCEN,zc,zname,VIEW:typeof VIEW!=='undefined'?VIEW:null,PRM:typeof PRM!=='undefined'?PRM:null,RX:typeof RX!=='undefined'?RX:null,FX:typeof FX!=='undefined'?FX:null,REP:typeof REP!=='undefined'?REP:null,SDR_STAGES:typeof SDR_STAGES!=='undefined'?SDR_STAGES:null,FICHAS:typeof FICHAS!=='undefined'?FICHAS:null};";

let bad = null; // primera llamada con argumento no finito del diagrama en curso
function fakeCtx() {
  const state = { font: '12px sans' };
  return new Proxy(state, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return s => ({ width: String(s).length * 7 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      return (...args) => {
        for (const a of args) if (typeof a === 'number' && !Number.isFinite(a) && !bad) bad = `${String(k)}(${args.map(String).join(', ')})`;
      };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

// `scen` y `etapa` viven en la parte con DOM; los gráficos SDR los leen como globales.
const sandbox = { console, Math, Number, String, Array, Object, Set, Map, JSON, Intl, isFinite, performance: { now: () => 0 }, scen: 'audio', etapa: 'labs' };
vm.createContext(sandbox);
try {
  for (const s of previos) vm.runInContext(fs.readFileSync(path.join(dir, s), 'utf8'), sandbox, { filename: s });
  vm.runInContext(pure, sandbox, { filename: path.basename(htmlPath) });
}
catch (e) { console.error('ERROR al evaluar utilidades/DIAG/SCEN:', e.stack); process.exit(1); }
const { DIAG, SCEN, VIEW, PRM, RX, FX, REP, SDR_STAGES, FICHAS } = sandbox.__out;

// 3a. Esquema de los bloques de los Labs
const ZONES = ['L1', 'L2', 'CH', 'L3', 'END'];
const REQ = ['id', 'zone', 'title', 'short', 'diag', 'dt', 'ds', 'caption', 'what', 'decision', 'kv', 'note', 'log', 'charts', 'parts', 'pk'];
const PKS = ['bits', 'half', 'sym', 'noisy', 'dec'];
const ids = new Set();
for (const [sk, sc] of Object.entries(SCEN)) {
  for (const f of ['tab', 'route', 'from', 'to', 'stages']) if (!sc[f]) errors.push(`${sk}: falta "${f}"`);
  if (!['rover', 'orbiter'].includes(sc.from) || !['rover', 'orbiter'].includes(sc.to) || sc.from === sc.to)
    errors.push(`${sk}: from/to deben ser "rover" y "orbiter" en sentidos opuestos`);
  const st = sc.stages || [];
  if (st.length < 3) errors.push(`${sk}: muy pocas etapas (${st.length})`);
  if (st.length > 16) warnings.push(`${sk}: ${st.length} bloques; con más de ~16 la U de la escena queda muy larga`);
  if (st.filter(s => s.zone === 'CH').length !== 1) errors.push(`${sk}: tiene que haber exactamente un bloque de canal (zona CH), que va en la curva de la U`);
  if (st.length && st[st.length - 1].zone !== 'END') warnings.push(`${sk}: la última etapa no es zona END (llegada)`);
  st.forEach((s, i) => {
    const tag = `${sk}[${i + 1}] ${s.id ?? '?'}`;
    for (const f of REQ) if (s[f] === undefined || s[f] === '') errors.push(`${tag}: falta "${f}"`);
    if (s.id && ids.has(s.id)) errors.push(`${tag}: id repetido`); ids.add(s.id);
    if (!ZONES.includes(s.zone)) errors.push(`${tag}: zona inválida "${s.zone}"`);
    if (s.diag && typeof DIAG[s.diag] !== 'function') errors.push(`${tag}: DIAG.${s.diag} no existe`);
    if (Array.isArray(s.charts)) {
      if (s.charts[0] && s.charts[0][1] !== s.diag) warnings.push(`${tag}: diag no coincide con el primer gráfico de charts`);
      s.charts.forEach((c, j) => { if (!Array.isArray(c) || c.length !== 2 || typeof DIAG[c[1]] !== 'function') errors.push(`${tag}: charts[${j}] inválido o DIAG.${c && c[1]} no existe`); });
    } else if (s.charts) errors.push(`${tag}: charts debe ser una lista`);
    if (Array.isArray(s.parts)) {
      if (s.parts.length < 2 || s.parts.length > 4) warnings.push(`${tag}: ${s.parts.length} subpartes (el despiece está pensado para 2 a 4)`);
      s.parts.forEach((p, j) => { if (!Array.isArray(p) || p.length !== 2) errors.push(`${tag}: parts[${j}] debe ser [nombre, detalle]`); else if (p.join('').includes('$')) warnings.push(`${tag}: parts[${j}] usa $ (los rótulos 3D no renderizan LaTeX)`); });
    }
    if (s.pk && !PKS.includes(s.pk)) errors.push(`${tag}: pk "${s.pk}" no es ${PKS.join(', ')}`);
    if (REP && typeof REP[s.id] !== 'function') warnings.push(`${tag}: falta REP['${s.id}'] (traza del símbolo seguido)`);
    if (Array.isArray(s.kv)) {
      if (s.kv.length < 2 || s.kv.length > 6) warnings.push(`${tag}: ${s.kv.length} cifras en kv (lo habitual es 4)`);
      s.kv.forEach((p, j) => { if (!Array.isArray(p) || p.length !== 2) errors.push(`${tag}: kv[${j}] debe ser [clave, valor]`); });
    } else if (s.kv) errors.push(`${tag}: kv debe ser una lista`);
    if (s.alt) {
      if (!s.mods) warnings.push(`${tag}: tiene alt pero no mods:1 (el selector no aparece)`);
      for (const [m, v] of Object.entries(s.alt)) {
        if (VIEW && !['bpsk', 'qpsk'].includes(m)) errors.push(`${tag}: alt.${m} no es una modulación conocida`);
        if (v.kv && (!Array.isArray(v.kv) || v.kv.some(p => !Array.isArray(p) || p.length !== 2))) errors.push(`${tag}: alt.${m}.kv mal formado`);
      }
    }
    if (s.short && s.short.length > 18) warnings.push(`${tag}: short "${s.short}" largo para la escena (>18)`);
    if (s.title && s.title.length > 24) warnings.push(`${tag}: title "${s.title}" largo para la escena (>24)`);
    if (s.log && s.log.length > 34) warnings.push(`${tag}: log largo para la bitácora (>34)`);
    if (s.note && s.note.length > 24) warnings.push(`${tag}: note largo (>24)`);
    // cifras con punto decimal en vez de coma (convención es-AR del resto del texto)
    for (const f of ['caption', 'what', 'decision', 'log', 'note']) {
      const hit = typeof s[f] === 'string' && s[f].match(/(?<!CCSDS )\b\d+\.\d+\b(?!-)/);
      if (hit) warnings.push(`${tag}: "${f}" usa punto decimal (${hit[0]}); el texto usa coma`);
    }
  });
}

// 3b. Etapas SDR (?etapa=sdr): capítulos del panel = los del guion + los que agregan los scripts
//     cargados por recorrido-sdr-panel.html (cada uno hace RECORRIDO_SDR.capitulos.push).
let capsSDR = 0;
try {
  const datos = fs.readFileSync(path.join(dir, 'recorrido-sdr-datos.js'), 'utf8');
  capsSDR = JSON.parse(datos.slice(datos.indexOf('=') + 1).trim().replace(/;$/, '')).capitulos.length;
  const panel = fs.readFileSync(path.join(dir, 'recorrido-sdr-panel.html'), 'utf8');
  for (const [, s] of panel.matchAll(/<script src="([^"]+)"><\/script>/g))
    if (!/^https?:/.test(s) && fs.existsSync(path.join(dir, s)))
      capsSDR += (fs.readFileSync(path.join(dir, s), 'utf8').match(/RECORRIDO_SDR\.capitulos\.push\(/g) || []).length;
} catch (e) { errors.push(`no se pudieron contar los capítulos SDR: ${e.message}`); }
if (SDR_STAGES) {
  for (const sk of Object.keys(SCEN)) {
    const st = SDR_STAGES[sk]?.sdr;
    if (!Array.isArray(st)) { errors.push(`SDR_STAGES.${sk}.sdr no existe`); continue; }
    st.forEach((s, i) => {
      const tag = `sdr/${sk}[${i + 1}] ${s.id ?? '?'}`;
      for (const f of ['id', 'zone', 'title', 'short', 'parts', 'capitulos', 'flujo']) if (s[f] === undefined || s[f] === '') errors.push(`${tag}: falta "${f}"`);
      if (Array.isArray(s.flujo) && s.flujo.length !== 3) errors.push(`${tag}: flujo debe ser [entrada, proceso, salida]`);
      for (const c of s.capitulos || []) if (!Number.isInteger(c) || c < 1 || c > capsSDR) errors.push(`${tag}: capítulo ${c} fuera de 1…${capsSDR}`);
      if (s.title && s.title.length > 24) warnings.push(`${tag}: title "${s.title}" largo para la escena (>24)`);
      if (Array.isArray(s.parts) && s.parts.length > 6) warnings.push(`${tag}: ${s.parts.length} subpartes en el despiece`);
    });
  }
}

// 4. Dibujo
const SIZES = [[360, 400], [640, 400], [900, 400], [1100, 400]];
const TIMES = [0, 0.3, 1.7, 4.2, 12.5, 60];
const used = new Set(Object.values(SCEN).flatMap(s => s.stages.flatMap(x => [x.diag, ...(x.charts || []).map(c => c[1])])));
const usedSDR = new Set(SDR_STAGES ? Object.values(SDR_STAGES).flatMap(e => Object.values(e).flatMap(st => st.flatMap(x => (x.charts || []).map(c => c[1])))) : []);
const jobs = [...used].filter(d => typeof DIAG[d] === "function").map(d => [d, (g, W, H, t) => DIAG[d](g, W, H, t)]);
for (const d of usedSDR) if (typeof DIAG[d] === 'function') for (const sk of Object.keys(SCEN))
  jobs.push([`${d}(${sk})`, (g, W, H, t) => { sandbox.scen = sk; sandbox.etapa = 'sdr'; try { DIAG[d](g, W, H, t); } finally { sandbox.scen = 'audio'; sandbox.etapa = 'labs'; } }]);
// Gráficos que solo aparecen en las fichas del despiece (FICHAS[..].vistas).
const usedFichas = new Set(FICHAS ? Object.values(FICHAS).flat().flatMap(f => (f?.vistas || []).map(v => v.diag)).filter(Boolean) : []);
for (const d of usedFichas) if (typeof DIAG[d] !== 'function') errors.push(`una ficha usa DIAG.${d}, que no existe`);
  else if (!used.has(d) && !usedSDR.has(d)) jobs.push([d, (g, W, H, t) => DIAG[d](g, W, H, t)]);
for (const sk of Object.keys(SCEN)) jobs.push([`intro(${sk})`, (g, W, H, t) => DIAG.intro(g, W, H, t, sk)]);
const MODS = VIEW ? ['bpsk', 'qpsk'] : [null];
for (const [name, fn] of jobs) {
  for (const mod of MODS) {
    if (VIEW) VIEW.mod = mod;
    const tag = mod ? `${name}[${mod}]` : name;
    outer: for (const [W, H] of SIZES) for (const t of TIMES) {
      bad = null;
      try { fn(fakeCtx(), W, H, t); }
      catch (e) { errors.push(`${tag} @${W}x${H} t=${t}: lanza ${e.message}`); break outer; }
      if (bad) { warnings.push(`${tag} @${W}x${H} t=${t}: coordenada no finita en ${bad}`); break outer; }
    }
  }
}
if (VIEW) VIEW.mod = 'bpsk';

// 5. Simulación en vivo: los motores con distintos controles y la traza de cada bloque
if (PRM && RX && FX) {
  const combos = [[6, 0, 0, 1], [0, 15, 1, 0], [12, 40, -1, 1], [10, 15, 0, 0]];
  for (const [ebn0, theta, delta, corr] of combos) {
    Object.assign(PRM, { ebn0, theta, delta, corr });
    try {
      RX.frame(); FX.frame();
      for (const [E, n] of [[RX, 'RX'], [FX, 'FX']]) {
        const b = E.ber(), v = E.evm();
        if (!Number.isFinite(b) || !Number.isFinite(v)) errors.push(`${n} con ${ebn0} dB/θ ${theta}/δ ${delta}: BER o EVM no finitas`);
      }
      if (ebn0 === 6 && theta === 0 && delta === 0) {
        if (RX.evm() < 0.3 || RX.evm() > 0.41) warnings.push(`RX a 6 dB: EVM en vivo ${RX.evm().toFixed(3)} lejos de 0,354`);
        if (FX.evm() < 0.5 || FX.evm() > 0.66) warnings.push(`FX a 6 dB: EVM en vivo ${FX.evm().toFixed(3)} lejos de 0,579`);
      }
      if (REP) for (const [sk, sc] of Object.entries(SCEN)) {
        const E = sk === 'audio' ? RX : FX, rec = E.recs[0];
        for (const st of sc.stages) if (REP[st.id]) { const r = REP[st.id](rec); if (!Array.isArray(r) || r.length !== 2 || r.some(x => typeof x !== 'string' || /NaN|undefined/.test(x))) errors.push(`REP['${st.id}'] devuelve ${JSON.stringify(r)}`); }
      }
    } catch (e) { errors.push(`simulación con ${ebn0} dB/θ ${theta}/δ ${delta}/corr ${corr}: lanza ${e.stack}`); }
  }
  Object.assign(PRM, { ebn0: 6, theta: 0, delta: 0, corr: 1 });
}
const unused = Object.keys(DIAG).filter(k => k !== 'intro' && !k.startsWith('_') && !used.has(k) && !usedSDR.has(k) && !usedFichas.has(k));
if (unused.length) warnings.push(`DIAG sin usar en SCEN, SDR_STAGES ni FICHAS: ${unused.join(', ')}`);

// 6. Archivos locales citados por las páginas
const raiz = path.resolve(dir);
const fuentes = fs.readdirSync(dir).filter(f => /\.(html|js|css)$/.test(f) && f !== 'laboratorio-sdr-audios.js');
const citados = new Map(); // ruta → primer archivo que la cita
const citar = (ref, desde) => {
  ref = ref.split(/[?#]/)[0];
  if (!ref || /^(https?:|data:|blob:|mailto:|javascript:)/.test(ref) || ref.includes('${')) return;
  if (!citados.has(ref)) citados.set(ref, desde);
};
for (const f of fuentes) {
  const t = fs.readFileSync(path.join(dir, f), 'utf8');
  for (const [, r] of t.matchAll(/(?:src|href)=\\?["']([^"'<>\\]+)\\?["']/g)) citar(r, f);
  for (const [, r] of t.matchAll(/["'`]([\w-]+\.(?:html|js|css))[?#"'`]/g)) citar(r, f);
  for (const [, r] of t.matchAll(/["'`]((?:recuperacion|analizador|figuras|registros)\/[\w./-]+)["'`]/g)) citar(r, f);
  for (const [, r] of t.matchAll(/sdrFotoAnalizador\("([\w-]+)"/g)) citar(`analizador/${r}.jpg`, f);
}
// Figuras de las fichas de los Labs: figura(título, archivo, pie) en la carpeta figuras/ por defecto.
for (const [, r] of js.matchAll(/figura(?:Lab2)?\('[^']*','([^']+\.png)'/g)) citar(`figuras/${r}`, path.basename(htmlPath));
for (const [ref, desde] of citados) {
  const abs = path.resolve(dir, ref);
  // Un enlace fuera de presentacion/ (p. ej. ../src/...) vale si el archivo existe en el repo.
  if (!fs.existsSync(abs)) errors.push(`${desde}: falta el archivo citado ${ref}${abs.startsWith(raiz + path.sep) ? '' : ' (fuera de presentacion/)'}`);
}

// Reporte
const n = Object.values(SCEN).map(s => `${s.tab[0]}: ${s.stages.length} etapas`).join(' · ');
const nSDR = SDR_STAGES ? Object.entries(SDR_STAGES).map(([k, e]) => `SDR ${k}: ${e.sdr?.length ?? 0} etapas`).join(' · ') : '';
console.log(`Archivo: ${htmlPath}\n${n}\n${nSDR} · ${capsSDR} capítulos en el panel SDR\nDiagramas probados: ${jobs.length} × ${SIZES.length} tamaños × ${TIMES.length} tiempos\nArchivos locales citados: ${citados.size}`);
for (const w of warnings) console.log('  ADVERTENCIA', w);
for (const e of errors) console.log('  ERROR', e);
console.log(errors.length ? `\n${errors.length} error(es).` : `\nOK (${warnings.length} advertencia(s)).`);
process.exit(errors.length ? 1 : 0);
