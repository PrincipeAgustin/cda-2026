---
name: presentacion-rober-orbitador
description: Iterar, corregir y ampliar la presentación interactiva "Rober ⇄ Orbitador" (presentacion/recorrido-rober-orbitador.html y sus archivos), una escena 3D por bloques que recorre la cadena de los Laboratorios 1, 2 y 3 de Comunicación Digital Avanzada y, en la etapa SDR, el paso al emulador SimPluto y al banco con Pluto+ a 915 MHz, con fichas animadas por capítulo, exploradores, BER con intervalos de confianza, un analizador virtual y un receptor que se simula en vivo. Usar siempre que se pida cambiar, mejorar, revisar o extender la presentación, "el recorrido", "la animación", una ficha o capítulo del SDR, el guion de la presentación, agregar o reordenar bloques, crear o retocar un gráfico, corregir cifras o textos, tocar la simulación en vivo, la escena 3D, el rover o el orbitador, o preparar la defensa, aunque no se nombre el archivo.
---

# Presentación Rober ⇄ Orbitador

`presentacion/` es una página estática sin build. La entrada es `recorrido-rober-orbitador.html`:
la cadena del enlace dispuesta como bloques 3D sobre un piso en forma de U (fila de transmisión,
canal en la curva, fila de recepción), con paquetes que viajan entre bloques. Al hacer clic en
un bloque la cámara vuela hacia él, el bloque se despieza en sus subpartes y el panel derecho
muestra sus fichas. Tiene dos ejes que se combinan:

| Parámetro | Valores | Qué cambia |
|---|---|---|
| `escenario` | `audio` (retorno Rober → TGO, QPSK) · `texto` (ida TGO → Rober, Manchester) | Sentido del enlace y carga |
| `etapa` | `labs` (por defecto) · `sdr` (también `emulador`, `banco`) | Labs 1–3 en simulación, o el paso al SDR |
| `vista` | `presentacion` (por defecto) · `estudio` | En SDR, panel para proyectar o con el guion completo |
| `cap` | número de capítulo del panel SDR (1…28) | Abre el bloque que lo contiene y esa pestaña |

En `etapa=labs` son 14 bloques (audio) y 13 (texto), con gráficos en canvas, la simulación en
vivo y la traza de un símbolo. En `etapa=sdr` son 10 etapas por enlace (Audio/Texto, Paquetes,
Trama, Forma de onda, Emulador y banco, Sincronización, Decisión y métricas, CRC y recuperación,
Archivo recuperado, Conclusiones); el panel derecho embebe en un iframe
`recorrido-sdr-panel.html` (o `recorrido-sdr-panel-estudio.html` con `vista=estudio`), una
pestaña por capítulo del guion. `index.html` y `recorrido-sdr.html` solo redirigen a la etapa
SDR (presentación y estudio).

Se usa en la defensa del trabajo, así que lo que dice tiene que poder sostenerse con el
repositorio. La prioridad es: **fidelidad de las cifras > claridad del diagrama > estética**.

## Flujo de trabajo

1. **Línea de base.** Antes de tocar nada, desde la raíz del repo:
   ```bash
   node .claude/skills/presentacion-rober-orbitador/scripts/verificar_animacion.mjs
   ```
   Solo necesita Node ≥ 18 (sin dependencias ni navegador). Así sabés si un error lo
   introdujiste vos o ya estaba.

2. **Ubicá el cambio.** Leé `references/arquitectura.md` (mapa de archivos, modelo de un bloque,
   etapa SDR, fichas animadas, recetas y trampas). En resumen:
   - Labs 1–3: textos y cifras de un bloque → objeto en `SCEN`; dibujo → `DIAG`; simulación en
     vivo → `qpskRun`, `fwdRun`, `engine`, `AUD`; traza → `REP`;
   - etapa SDR, escena: `construirSDR`, `recorridoUnificado` (título, subpartes, `capitulos`,
     `flujo` de cada etapa), `CIERRE`, `FICHAS`, `SDR_PARTE_DESTINO` (qué paso de qué ficha abre
     cada subparte 3D) y los nombres de las pestañas (`nombresVistaSDR`, `nombresVistaTexto`);
   - etapa SDR, panel: `recorrido-sdr.js` (navegación por capítulos y secciones) y las fichas en
     `recorrido-sdr-exploradores.js`, `-decision.js`, `-tasa.js`, `-archivo.js`, `-blanqueo.js`,
     `-cierre.js`;
   - títulos de capítulos y secciones, tablas y notas del orador → el guion
     `presentacion/generador/guion_sdr_paso_a_paso.md` (se regenera, ver paso 4);
   - analizador virtual → `laboratorio-sdr.html` y `laboratorio-sdr*.js`.

3. **Conseguí las cifras en el repo, no de memoria.** `references/fuentes-de-datos.md` dice de
   dónde sale cada cifra. Si una cifra nueva no está en el repo, calculala con el código o los
   datos del repo y decilo, o preguntá; no la inventes.
   - Distinguí en el texto **medido**, **decisión de diseño** e **ilustrativo**. Un diagrama
     cualitativo debe decir «ilustrativa» o mostrar solo valores medidos en sus rótulos.
   - Cada BER medida va con su conteo de errores y bits y su intervalo del 95 % (normal, o
     Poisson exacto con pocos errores; con 0 errores, la cota 3/N), y en los gráficos con barras.
   - No afirmes conformidad con Proximity-1 ni que NASA transmitió estos archivos: es un modelo
     académico con referencias (CCSDS, *Mars Relay Network Handbook* R4).

4. **Editá respetando las convenciones** (detalle en la arquitectura):
   - sin build; lo único externo son las fuentes IBM Plex (Google Fonts), KaTeX 0.16.11 y
     three.js 0.160.0 por importmap (jsDelivr). Sin conexión, las fórmulas quedan como `$…$` y la
     escena cae a la planta 2D (`draw2D`); el resto funciona igual. Tiene que andar abierta como
     `file://`: por eso los audios del analizador van en base64 (`laboratorio-sdr-audios.js`);
   - rutas siempre relativas a `presentacion/`. Lo que la página cita como respaldo vive en
     `registros/` (JSON y tablas de ensayos), `figuras/` (PNG de los Labs), `analizador/` (fotos)
     y `recuperacion/` (audio y texto recuperados en el emulador). Si un archivo no está en el
     repo, no lo enlaces;
   - las líneas «Fuente:» de las fichas citan archivos que existen en este repo (`src/cda/…`,
     `packages/pluto-emu/…`, `presentacion/registros/…`) o una sección de un notebook. Nada de
     ids de bitácoras internas («D35», «I.6»), documentos privados ni nombres de capturas crudas;
   - **el guion manda los capítulos**: si cambiás un título de capítulo o de sección, o una tabla,
     editá el guion y regenerá (no edites `recorrido-sdr-datos.js` ni `recorrido-sdr-guion.js` a
     mano):
     ```bash
     uv run --group presentacion python presentacion/generador/generar_recorrido_sdr.py
     ```
     Un `### ` nuevo agrega una pestaña de sección a ese capítulo. Los capítulos que agregan los
     scripts (`RECORRIDO_SDR.capitulos.push(...)`: Whitening, Recepción y tasa, Archivo recuperado)
     no van en el guion, o quedarían repetidos;
   - fórmulas en LaTeX entre `$…$` (KaTeX en HTML; `texParse`/`mathTxt` en el canvas). En los
     strings JS el backslash va doble. Sin `$` en `title`, `short`, `note` ni `parts` (rótulos 3D);
   - todo tiene que entrar en una pantalla de 1200×900: escena a la izquierda, panel de unos
     500 px a la derecha (canvas de gráfico ≈ 460 × 400 px; diseñá para ese ancho) y dock de
     200 px abajo. Debajo de 860 px todo se apila;
   - español rioplatense, decimales con coma (`2,388 MHz`), miles con espacio fino
     (`38 412 784`); los identificadores de normas conservan su punto (`CCSDS 211.0-B-6`);
   - color por zona: Lab 1 ámbar `COL.l1`, Lab 2 cian `COL.l2`, canal violeta `COL.ch`, Lab 3 rosa
     `COL.l3`; cifras **en vivo** (calculadas en la página) siempre rotuladas así y en rosa.

5. **Estilo de las fichas SDR** (lo que vienen pidiendo los últimos cambios):
   - cada tema se explica **una sola vez** en todo el recorrido: si otra ficha ya muestra una
     duración, una cifra o un paso, se referencia, no se repite (la trama no repite la forma de
     onda; «Canal real» mide, «Canal emulado» aplica, «Real frente a emulado» compara);
   - cada paso es `sdrPasoPaquete(qué, por qué, fuente)`: qué se hace, por qué se hace así y de
     dónde sale. Cuando un paso se aparta de lo esperable (p. ej. por qué no hay segundo filtrado
     en Manchester), el «por qué» lo dice;
   - las ramas que corren en paralelo se dibujan en paralelo, como en el código (QPSK: rama de
     detección RRC → Schmidl-Cox → meseta → CFO grueso, y rama de datos sin ese RRC → LTF →
     filtro acoplado → CFO fino y fase), con una llave por rama;
   - las subpartes 3D de una etapa reflejan los pasos de su ficha, en el mismo orden y con los
     mismos nombres; si agregás o movés un paso, actualizá `parts` y `SDR_PARTE_DESTINO`;
   - las animaciones avanzan por cuadros y se pausan al final; no reconstruyas la escena en cada
     cuadro (parpadea): solo se reemplaza el HTML si cambió;
   - el orden de recepción en la ida es Whitening, CRC, Leer paquete, Tasa.

6. **Verificá en dos niveles.**
   - Script: `verificar_animacion.mjs` tiene que dar `OK` (esquema de `SCEN` y de las etapas SDR,
     capítulos que existen, dibujo de cada gráfico, simulación en vivo y archivos locales citados).
   - Visual: el script no ve solapamientos ni legibilidad. Abrí la página servida y recorré lo
     que tocaste (procedimiento abajo).

7. **Cerrá.** Contá qué cambió y qué cifras nuevas usaste con su fuente. Si el usuario pide
   commit: mensaje en español, en imperativo y que diga el porqué (p. ej. «Separar en la
   sincronización QPSK la rama de detección y el filtro acoplado»), agregando solo los archivos
   de `presentacion/` y de la skill.

## Verificación visual

La vista previa integrada abre los `file://` como `data:` y bloquea three.js, KaTeX, las
fuentes y los iframes: ahí solo se ve la planta 2D. Para probar de verdad, serví la carpeta
(`uv run python -m http.server 8765 -d presentacion`, o una configuración en
`.claude/launch.json` con ese comando) y abrí con `preview_start`
`http://localhost:8765/recorrido-rober-orbitador.html` (agregá `?etapa=sdr`, `&escenario=texto`,
`&vista=estudio`, `&cap=N` según lo que revises).

1. `resize_window` a 1200×900: todo tiene que entrar sin scroll de página.
2. Abrí un bloque con `javascript_tool`: `APP.select(8); 1` (índice desde 0; `APP.select(-1)`
   vuelve a la vista general). En SDR, las pestañas del panel son `[data-ficha]`; el contenido
   está en el iframe `.sdr-panel-frame`, con sus secciones en `[data-sub]` y sus vistas en
   `[data-sdr-vista]`. Esperá ~3 s al vuelo de la cámara.
3. Para revisar muchos gráficos de los Labs juntos, dibujalos en una grilla al ancho real del
   panel (460 × 400) y usá `zoom`:
   ```js
   window.grid=(names,t)=>{let o=document.getElementById('ov');if(o)o.remove();o=document.createElement('div');o.id='ov';
     o.style.cssText='position:fixed;inset:0;z-index:99;background:#090d16;display:grid;grid-template-columns:repeat(2,460px);gap:8px;padding:8px';
     document.body.appendChild(o);for(const n of names){const c=document.createElement('canvas');c.style.cssText='width:460px;height:400px';
     o.appendChild(c);c.width=920;c.height=800;const g=c.getContext('2d');g.setTransform(2,0,0,2,0,0);DIAG[n](g,460,400,t)}};
   for(let i=0;i<40;i++){RX.frame();FX.frame()};grid(['rBER','rEVM','fDet','fTexto'],6)
   ```
4. Errores: `read_console_messages` (`onlyErrors: true`), también dentro del iframe, después de
   recorrer cada bloque y cada pestaña.
5. `resize_window` `mobile` y `document.documentElement.scrollWidth === innerWidth`. Al
   terminar, `resize_window` con `preset: "desktop"`.

Si el panel del navegador está oculto, la página corre como pestaña de fondo y el bucle se
frena: las cifras en vivo avanzan lento, no es un error.

Qué mirar: rótulos de bloques que se pisan, la cámara tapada por otro bloque, rótulos del
canvas cortados a 460 px, el alto del iframe (lo ajusta el mensaje `sdrAlto`), y que cada
subparte 3D lleve al paso correcto de su ficha.
