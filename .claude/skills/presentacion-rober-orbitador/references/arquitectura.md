# Arquitectura de `presentacion/`

## Contenido

0. Archivos de la carpeta
1. Mapa de `recorrido-rober-orbitador.html`
2. Modelo de un bloque (`SCEN`)
3. Gráficos (`DIAG`) y primitivas
4. Simulación en vivo
5. Interfaz: disposición, paquetes, panel y traza
6. Escena 3D
7. Etapa SDR en la escena
8. Panel SDR (iframe) y fichas animadas
9. Guion y generador
10. Recetas
11. Trampas conocidas

## 0. Archivos de la carpeta

| Archivo | Qué es |
|---|---|
| `recorrido-rober-orbitador.html` | Página principal: escena 3D, Labs 1–3 y etapa SDR. Carga antes del script inline `sdr-datos.js` (`BARRIDO_S1`, barrido de ganancia del banco y del emulador) y `graficos-sdr.js` (`GraficaSDR`, ejes y escala de probabilidad). |
| `index.html`, `recorrido-sdr.html` | Redirecciones a `?etapa=sdr&vista=presentacion` y `&vista=estudio`. Aceptan `enlace=qpsk|man`, `#cap-N` y `etapa=comparativa` (capítulo de cierre). |
| `recorrido-sdr-panel.html` | Panel SDR para proyectar (va en el iframe). Carga `recorrido-sdr.css`, `sdr-datos.js`, `graficos-sdr.js`, `recorrido-sdr-datos.js`, `laboratorio-sdr-audios.js`, las fichas (`recorrido-sdr-exploradores.js`, `-decision`, `-tasa`, `-archivo`, `-blanqueo`, `-cierre`) y `recorrido-sdr.js`. Muestra las tablas del guion en «Tablas de resultados». |
| `recorrido-sdr-panel-estudio.html` | Panel SDR de estudio: además carga `recorrido-sdr-guion.js` (notas del orador por sección) y KaTeX. Tiene el enlace «Abrir versión para proyectar». |
| `recorrido-sdr-datos.js`, `recorrido-sdr-guion.js` | **Generados** por `generador/generar_recorrido_sdr.py`. No se editan a mano. |
| `laboratorio-sdr.html` + `laboratorio-sdr.js`, `-modelo.js`, `-barrido.js`, `-audio.js`, `-audios.js` | Analizador virtual del banco (espectro, presupuesto, barrido S1). `-audios.js` trae los WAV en base64 para que funcione como `file://`. |
| `analizador/*.jpg` | Fotos del Anritsu MS2038C y del montaje (las usa `sdrFotoAnalizador`). |
| `recuperacion/` | Audio y texto recuperados en el emulador y su resumen. |
| `figuras/*.png` | Figuras de los notebooks de los Labs 1 y 2 que muestran las fichas de la etapa `labs` (`figura(...)`, carpeta por defecto `figuras`). |
| `registros/` | Copias de los registros de ensayo que leen el generador y los enlaces «Fuente» (barridos S2 y S7 del emulador, resúmenes de recuperación, tablas de comparación banco/emulador). |
| `generador/` | `guion_sdr_paso_a_paso.md` y `generar_recorrido_sdr.py`. |

## 1. Mapa de `recorrido-rober-orbitador.html`

Buscá los bloques por su comentario marcador (los números de línea cambian):

| Marcador / elemento | Qué contiene |
|---|---|
| `<style>` | Tokens en `:root` (`--l1 --l2 --ch --l3`, `--pw` ancho del panel, `--dock` alto del dock), HUD (`.hud`, `.brand`, `.toolbar`, `.caption`, `.dock`, `.panel`), rótulos 3D (`.bl` bloque, `.pl` subparte, `.zl` zona, `.ml` modelo, `.pk` paquete seguido). Debajo de 860 px todo se apila. |
| HTML del `body` | `#stage` (`#viewport` con `#cv2d`, `#labels` y `#tip`; marca con pestañas; barra de acciones; epígrafe `#caption` con `#prog`; dock con la simulación `#sEb #sTh #sDe #sCorr #stats` y la traza `#trace`) y el panel `#panel`. |
| `/* ===== utilidades` | `COL`, `fmt` (es-AR), `mulberry`, `BITS`, `VIEW`/`isQ`, `rrc`, `rcSpec`, `sinc`, `rcp`. |
| `/* ===== primitivas de dibujo` | `TEXSYM`/`texParse`/`mathTxt` (LaTeX en canvas), `frame`, `plot`, `fillUnder`, `txt`, `box`, `arrow`, `hbars`, `iqAxes`, `dotc`, `ease`, `clamp`. |
| `/* ===== diagramas` | `dScrambler`, `dPSD`, `dTasa` y `DIAG` con `intro` y los gráficos de los Labs 1–2 (`a…`, `t…`). |
| `/* ===== simulación en vivo (Lab 3)` | `PRM` (controles), `Qf`, `wilson`, `thQPSK`, `thFWD`, `sci`, `cfmt`, `thin`; datos embebidos (`TEXTO`, `PN255`, `TXT_BITS`, `AUDIO_B64` → `AUD_SCR`, `AUD_TX`); pulsos `P49`, `PB57`; motores `qpskRun`, `fwdRun`, `engine` → `RX`, `FX`; `AUD`; cifras del notebook `CURVA_R`, `CURVA_F`, `PRIORS`. |
| `/* ===== gráficos del Lab 3` | Primitivas `legendRow`, `stems`, `logChart`, `liveBadge`; plantillas `dAWGN`, `dMFlive`, `dEye`, `dBERc`, `dEVMc`, `dRows`, `dConst`; `Object.assign(DIAG,{r…, f…})`. |
| `/* ===== escenarios` | `zc`, `zname`, `SCEN = {audio, texto}` y `REP` (traza del símbolo por bloque). |
| etapa SDR (antes de `interfaz`) | `ficha`, `FICHAS`, `construirSDR`, `CIERRE`, `SDR_STAGES = {audio, texto}` con `emulador`, `banco` y `sdr` (`recorridoUnificado`), `SDR_UI`, `SDR_METRICAS` y los gráficos `sdr…` (`sdrFrame`, `sdrFields`, `sdrBandwidth`, `sdrSweep`, …) que leen `scen` y `etapa` como globales. |
| `/* ===== interfaz` | **Desde acá hay DOM.** `SDR_NOMBRES`, `mostrarGuion` (`vista=estudio`), `stages()` (elige `SCEN` o `SDR_STAGES` según `etapa`), `nombresVistaSDR`, `panelUnificado`, `SDR_PARTE_DESTINO`, `irParteSDR`, `buildLayout`, `partPos`, `posAt`, paquetes (`PK`, `spawn`, `stepPackets`), traza, `renderPanel`, audio (`play`), `renderCaption`, `select`, `setScen`, `updateStats`, planta 2D (`draw2D`), `loop`, controles, `window.APP`. |
| `<script type="module">` | Escena three.js: `build`, cámara (`homeView`, `focusView`, `flyTo`), interacción (raycast), `render`; publica `window.Scene3D`. |

El verificador carga `sdr-datos.js` y `graficos-sdr.js` y evalúa en Node todo lo anterior a
`interfaz`: mantené esa parte **libre de DOM** (nada de `document`, `window`, `atob` ni
`AudioContext`). `scen` y `etapa` se declaran en la parte con DOM; el verificador los define
como globales para dibujar los gráficos SDR.

## 2. Modelo de un bloque

```js
{id:'r-mf',            // único; prefijo a- (Lab 1–2 audio), t- (Lab 1–2 texto), r- / f- (Lab 3 retorno / forward)
 zone:'L3',            // L1 · L2 · CH (canal, exactamente uno, va en la curva de la U) · L3 · END (destino)
 sec:'Lab 3 § 4',      // sección del notebook que respalda el bloque (la ficha la muestra)
 title:'Filtro acoplado', short:'h[n] = p[48 − n]',   // rótulo 3D (≤24 y ≤18 caracteres, sin $)
 diag:'rMF',           // = charts[0][1]
 charts:[['Pulso y cascada','rMF'],['Respuesta en frecuencia','rMFf'],['Salida en vivo','rMFlive']],
 parts:[['Línea de retardo','48 muestras'],…],         // despiece: 2 a 4 subpartes [nombre, detalle], sin $
 pk:'noisy',           // forma/color del paquete en el bloque: bits · half · sym · noisy · dec
 ico:'h*',             // texto del techo del bloque (≤5 caracteres)
 extra:'audio',        // opcional: botones ▶ de audio en el panel
 dt:'…', ds:'…',       // título (no se muestra) y subtítulo del panel
 caption:'…', what:'…', decision:'…', kv:[[k,v],…], note:'…', log:'…'}
```

`mods:1` + `alt:{qpsk:{…}}` como antes, solo en los bloques del Lab 2 del audio. `VIEW.mod` arranca
en `qpsk` (lo que recibe el Lab 3); el verificador dibuja cada gráfico con las dos.

Escenario: `{tab:[título, subtítulo], route:'HTML', from:'rover'|'orbiter', to:…, stages:[…]}`.
La U se arma sola: los bloques anteriores al canal van en la fila de transmisión (z > 0) y los
posteriores en la de recepción (z < 0); `from` decide qué modelo va en cada punta.

`REP[id](rec)` devuelve `[rótulo corto del paquete, detalle para la traza]`. `rec` es un registro
del motor: retorno `{j,b0,b1,ar,ai,zr,zi,d0,d1,e,sr,si,rr,ri}` (j = índice de bit en el segundo
de audio), forward `{k,b,zr,zi,d,e}` (k = índice de bit del parche).

## 3. Gráficos

Firma: `DIAG.nombre = function(g, W, H, t)`, px CSS, `H` = 400 y `W` ≈ 460 en el panel (el
verificador prueba 360, 640, 900 y 1100). `t` = segundos desde que se abrió el bloque o la
pestaña, por la velocidad. Cachés costosas en claves con `_` (`DIAG._casc`, `DIAG._mff`).

Para los gráficos en vivo llamá primero a `RX.ensure()` / `FX.ensure()`. Plantillas útiles:
`dBERc` (curva log con puntos del notebook + punto en vivo con IC de Wilson), `dEVMc`, `dEye`,
`dConst` (constelación con cifras al costado), `dRows` (barras con marcas de teoría y EVM),
`dAWGN`, `dMFlive`. Rotulá lo calculado en la página con `liveBadge` o en rosa (`COL.l3`).

## 4. Simulación en vivo

- `qpskRun(bits, pos, nsym, rng, keep)`: retorno muestra a muestra. Mapeo Gray del Lab 2
  (Q = 1 − 2b₀, I = 1 − 2b₁), RRC de energía 1 con g = √8 (potencia 1), ruido con
  N0 = (Ps·Fs/Rb)/γ = 4/γ, rotación θ, filtro acoplado evaluado en `kL + δ` (equivale a
  `48 + 8k + δ`), decisión por signos. Con `keep` guarda ventana, ojo y ruido para los gráficos.
- `fwdRun(rng)`: un paquete con el parche completo. Q = √8·sinβ·Σ c_m p, I = cosβ constante,
  N0 = 16/γ, θ̂ = arg(media de r), corrección opcional, filtro acoplado `PB57` normalizado por
  2√8 (los datos quedan en ±sinβ). Bit 1 si Im z > 0.
- `engine('r'|'f')` acumula bits, errores y EVM; se reinicia cuando cambia `prmKey()`. El bucle
  corre `RX.frame()` cada 0,12 s o `FX.frame()` cada 0,35 s solo para el escenario visible.
- `AUD.compute()`: el segundo de audio completo con el modelo equivalente en los instantes de
  decisión (parte útil por la cascada `p∗p` y ruido de varianza 1/(4γ) por eje): responde al
  instante. Lo dice en su rótulo; no lo presentes como muestra a muestra.
- Validación hecha al escribirlo: `TXT_BITS` = bits aleatorizados del parche del notebook del
  Lab 3 (0 diferencias), `AUD_TX` = audio decodificado de esos bits (mismas muestras), ISI de las cascadas 0,1033 % y
  0,0727 %, y BER/EVM en vivo dentro de la dispersión de las cifras del notebook (6 dB,
  fase 15°, δ = ±1, forward con y sin corrección).

## 5. Interfaz

- `buildLayout()`: `S` = 2,4 entre bloques, filas en z = ±2,3, canal en la curva; cada bloque
  tiene `en`/`ex` (entrada/salida) y `d` (dirección del flujo).
- `EX[i]` ∈ [0, 1] es el despiece; el bucle lo lleva a 1 en el bloque abierto. `partPos(i,k)` da
  la posición 3D de la subparte (arco sobre el bloque).
- `posAt(u)`: u en bloques; 35 % del tramo en el caño y 65 % por dentro del bloque, pasando
  por las subpartes si está abierto. Los paquetes se frenan a la mitad dentro del bloque abierto.
- `select(i)` abre el bloque (−1 = vista general): panel, epígrafe, cámara, nota flotante.
  `▶ Recorrido` avanza cada `DWELL` (9,5 s) / velocidad.
- Traza: el paquete seguido (`tracked`) completa una ficha por bloque con `REP`.
- Sin WebGL (o sin red) se dibuja `draw2D`: planta de la U con los mismos datos.

## 6. Escena 3D

`build()` arma piso, plataformas, losetas por zona con su rótulo, caños, bloques (cuerpo
`RoundedBoxGeometry`, banda de color, tapa con el `ico`, LED), subpartes, rover y TGO
(`mkRover`, `mkOrbiter`), sprites de paquetes, anillo, rótulo y estela del paquete seguido.
`render()` aplica `EX` (cuerpo translúcido, tapa que se desvanece, subpartes que suben), los
destellos al pasar un paquete y el nivel de detalle de los rótulos (completos solo si hay más de
132 px entre bloques vecinos, y con un bloque abierto, solo él y sus vecinos). `focusView` mira
el bloque desde afuera de la U con 9,6 de distancia y 42° de elevación; `homeView` encuadra la U
según el ancho visible. `setViewOffset` corre la imagen hacia arriba para dejar libre el dock.
Los `CSS2DObject` usan `center` (no `transform` en CSS: el renderer lo pisa).

## 7. Etapa SDR en la escena

- `stages()` devuelve `SDR_STAGES[scen].sdr` con `?etapa=sdr` (las claves `emulador` y `banco`
  muestran las cadenas viejas separadas, sin uso en la presentación actual).
- Cada etapa SDR es un bloque como los de los Labs con tres campos más: `capitulos` (números del
  panel SDR, desde 1, que muestra como pestañas), `flujo` (`[entrada, proceso, salida]`, el
  recuadro de arriba del panel) y `sdr:true`. Las etapas 1–5 de TX y las de RX se arman con
  `etapaSDR(i, título, short, capitulos, flujo)` a partir de `construirSDR(audio, banco)`;
  `CIERRE` es la etapa final con capítulo 25.
- `parts` son las subpartes del despiece 3D. Al hacer clic en una, `irParteSDR` busca en
  `SDR_PARTE_DESTINO[título][nombre de la subparte]` un destino `[pestaña, vista, paso]`, cambia
  de pestaña si hace falta y le manda al iframe `{sdrIr:{vista, paso}}` por `postMessage`.
  Mantené los nombres de `parts` iguales a las claves de `SDR_PARTE_DESTINO` y a los pasos de la
  ficha.
- `panelUnificado` arma el panel: insignia, título, `flujo`, pestañas `[data-ficha]` con
  `nombreFichaSDR(n)` (en `texto`, `nombresVistaTexto` pisa a `nombresVistaSDR`) y el iframe
  `recorrido-sdr-panel[-estudio].html?embed=1&enlace=qpsk|man&sub=0#cap-N`, más los enlaces
  «Abrir versión para proyectar» (solo estudio) y «Analizador SDR ↗»
  (`laboratorio-sdr.html?vista=…&enlace=…&cap=N#analizador-principal`).
- El iframe avisa su alto con `parent.postMessage({sdrAlto})`; así el único desplazamiento es el
  del panel derecho.
- Al cargar, `?cap=N` abre la etapa cuyo `capitulos` incluye N y elige esa pestaña.

## 8. Panel SDR (iframe) y fichas animadas

`recorrido-sdr.js` lee `RECORRIDO_SDR = {capitulos, s2, s7, forward, recuperados}`. Adentro,
`cap` es el índice desde 0 (el capítulo N del URL es `cap = N − 1`) y `sub` la sección
(`### ` del guion). `groups` agrupa los capítulos en el índice lateral (Trama y sincronización,
Emulador y banco, Entrega por paquetes, Señal y métricas, Recuperación y cierre). `render()`:

1. pestañas de sección `[data-sub]` (se ocultan o renombran con `sdrSeccionOculta`,
   `sdrTituloSeccion`);
2. contenido: `vistaAnimadaSDR()` si el capítulo tiene fichas animadas, si no `demos[cap]()`
   (exploradores interactivos más viejos);
3. estudio: notas del orador `RECORRIDO_SDR_GUION[cap][sub]`; presentación: las tablas de la
   sección en «Tablas de resultados».

Fichas animadas (`recorrido-sdr-exploradores.js`): `sdrBloquesActivos[cap]` (y `sdrVistasMan`
para la ida) es una lista de vistas `[nombre, cuadros, pintar, cuadrosPorPaso?]`. `pintar(paso,
cuadro)` devuelve el HTML de ese momento; la barra Pausar / Paso → / Posición recorre los
cuadros y la reproducción se pausa al final. Solo se reemplaza el HTML si cambió (evita el
parpadeo de canvas y audios). Ayudantes:

- `sdrPasoPaquete(qué, porQué, fuente)` → tarjeta con «Por qué:» y «Fuente:» visibles;
- `sdrFilaPasos(etapas, paso, columnas)` → fila de pasos con el activo resaltado;
- `sdrNota(texto)` → nota al pie; `sdrFotoAnalizador(archivo, pie)` → `analizador/<archivo>.jpg`;
- `tabla`, `campos`, `tarjeta`, `controls`, `select`, `slider` y `GraficaSDR` para gráficos.

Los capítulos 26 a 28 los agregan `recorrido-sdr-tasa.js`, `-archivo.js` y `-blanqueo.js` con
`RECORRIDO_SDR.capitulos.push(...)` (por eso el panel tiene 28 capítulos y el guion 25). El
cierre (`-cierre.js`) dibuja simulación, emulación y banco de los dos enlaces con sus BER, el
conteo de errores y el intervalo del 95 % (`sdrIC`: normal, o Poisson exacto con pocos errores).

## 9. Guion y generador

`generador/guion_sdr_paso_a_paso.md`: cada `## ` es un capítulo y cada `### ` una sección. Los
enlaces se escriben relativos a `generador/` (`../registros/…`, `../../src/cda/…`) y el generador
los pasa a relativos a `presentacion/`. `\(…\)` se convierte en `$…$`. El generador escribe
`recorrido-sdr-datos.js` (títulos, tablas de cada sección y los registros de `registros/`) y
`recorrido-sdr-guion.js` (el HTML completo de cada sección, solo para la vista de estudio).

```bash
uv run --group presentacion python presentacion/generador/generar_recorrido_sdr.py
```

## 10. Recetas

**Corregir una cifra**: en el bloque (`kv`, `what`, `decision`, `caption`, `note`, `log`), en el
gráfico si la dibuja y, si es del Lab 3, en `CURVA_R`/`CURVA_F`/`PRIORS` (buscá el número viejo).

**Agregar un bloque**: objeto en `stages` en el orden de la cadena (antes o después del canal
según su fila), sus `DIAG`, su `REP`. Con más de ~8 bloques por fila la U se alarga: revisá el
encuadre general.

**Agregar un gráfico a un bloque**: método en `DIAG` y una entrada en `charts`.

**Cambiar la simulación**: tocá `qpskRun`/`fwdRun` y repetí la validación de la sección 4
(BER/EVM en vivo frente al notebook del Lab 3, `notebooks/03_recepcion.ipynb`).

**Agregar un paso a una ficha SDR**: el paso en la función `pintar` de la vista (con su
`sdrPasoPaquete`), el número de cuadros en `sdrBloquesActivos` (o en el arreglo de cuadros por
paso), la subparte en `parts` de la etapa y su destino en `SDR_PARTE_DESTINO`. Revisá que el
tema no esté ya en otra ficha.

**Agregar o renombrar un capítulo o sección SDR**: en el guion, regenerá, y si cambian los
números, actualizá `capitulos` de las etapas, `nombresVistaSDR`, `groups`, `demos` y las claves
numéricas de `sdrBloquesActivos`/`sdrVistasMan` (índices desde 0).

## 11. Trampas conocidas

- `-x**2` es error de sintaxis en JS: escribí `-(x**2)`. El verificador lo detecta.
- `texParse` no tiene `\frac` ni `\hat`: en el canvas escribí `a/(b)` y `θ̂` literal.
- En la vista previa integrada los `file://` se abren como `data:` sin red: no hay 3D ni KaTeX,
  y el iframe del panel SDR no carga. Serví la carpeta con `http.server`.
  `history.replaceState` va dentro de `try`.
- Los `const` del script clásico (`SCEN`, `REP`, `zc`…) se leen desde el módulo por nombre:
  no los conviertas en `let` dentro de un bloque.
- Un rótulo largo en el canvas no se corta solo: probá a 460 px, que es el ancho real del panel.
- Capítulos: en el URL y en `capitulos` se cuentan desde 1; adentro de `recorrido-sdr.js`
  (`cap`, `sdrBloquesActivos`, `demos`) desde 0.
- Si el guion vuelve a traer como `## ` o `### ` un capítulo que ya agrega un script con
  `capitulos.push` (Whitening, Recepción y tasa, Archivo recuperado), aparece dos veces.
