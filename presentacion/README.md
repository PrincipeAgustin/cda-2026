# Presentación: recorrido Rober ⇄ Orbitador

Página interactiva que se usó para presentar el trabajo. Recorre el enlace bloque por bloque en
una escena 3D: primero la cadena de los Labs 1 a 3 en simulación y después el paso al SDR, con
el emulador SimPluto y el banco con un Pluto+ a 915 MHz. Cada bloque se abre en sus partes y
muestra fichas con gráficos, cifras y animaciones paso a paso. Tiene dos enlaces:

- **Retorno** (`audio`): Rober → TGO, audio del vuelo de Ingenuity, QPSK.
- **Ida** (`texto`): TGO → Rober, parche de configuración en ASCII, Manchester con portadora residual.

## Cómo abrirla

Lo más simple es abrir `index.html` (etapa SDR) o `recorrido-rober-orbitador.html` (empieza por
los Labs) con doble clic: funciona como archivo local. Hace falta internet para la escena 3D
(three.js), las fórmulas (KaTeX) y las fuentes; sin conexión la escena cae a una planta 2D y el
resto anda igual.

Si el navegador pone trabas con archivos locales, serví la carpeta desde la raíz del repo:

```bash
uv run python -m http.server 8000 -d presentacion
```

y abrí <http://localhost:8000/> (va directo a la etapa SDR) o
<http://localhost:8000/recorrido-rober-orbitador.html> (empieza por los Labs).

### Parámetros del URL

| Parámetro | Valores | Para qué |
|---|---|---|
| `etapa` | `labs` (por defecto), `sdr` | Labs 1 a 3, o emulador y banco SDR |
| `escenario` | `audio` (por defecto), `texto` | Retorno o ida |
| `vista` | `presentacion` (por defecto), `estudio` | En SDR: panel para proyectar, o con el guion completo para estudiar |
| `cap` | 1 a 28 | En SDR: abre el bloque que contiene ese capítulo, en esa pestaña |

Ejemplos: `recorrido-rober-orbitador.html?etapa=sdr&escenario=texto&cap=5`,
`recorrido-rober-orbitador.html?etapa=sdr&vista=estudio`.

`index.html` (proyectar) y `recorrido-sdr.html` (estudio) redirigen a la etapa SDR y aceptan
`enlace=qpsk` o `enlace=man` (retorno o ida) y `#cap-N`. El analizador virtual
(`laboratorio-sdr.html`) acepta `vista`, `enlace` y `cap`.

## Controles

| Acción | Cómo |
|---|---|
| Bloque siguiente / anterior | → / ←, o los botones ⟵ ⟶ |
| Recorrido guiado (avanza solo) | Espacio, o ▶ Recorrido; la velocidad se elige al lado |
| Volver a la vista general | Esc, ⌂, o ✕ en el panel |
| Ir al cierre | Cierre |
| Abrir un bloque | Clic en el bloque; clic en una de sus partes lleva al paso correspondiente de la ficha |
| Girar / acercar la escena | Arrastrar / rueda del mouse |
| Pausar el flujo de paquetes | ⏸ |
| Fichas animadas del SDR | Pausar, Paso → y la barra de posición debajo de cada animación |

En la etapa de los Labs, abajo hay una simulación en vivo del receptor (Eb/N0, fase y desfase
de muestreo elegibles) y la traza de un símbolo bloque por bloque.

## Organización

| Archivo o carpeta | Qué tiene |
|---|---|
| `recorrido-rober-orbitador.html` | Página principal: escena 3D, Labs 1 a 3 y etapa SDR |
| `index.html`, `recorrido-sdr.html` | Atajos a la etapa SDR (proyectar y estudio) |
| `recorrido-sdr-panel.html`, `recorrido-sdr-panel-estudio.html` | Panel SDR que se embebe a la derecha, un capítulo por pestaña |
| `recorrido-sdr.js`, `recorrido-sdr.css` | Navegación del panel SDR |
| `recorrido-sdr-exploradores.js`, `-decision.js`, `-tasa.js`, `-archivo.js`, `-blanqueo.js`, `-cierre.js` | Fichas animadas de cada capítulo |
| `recorrido-sdr-datos.js`, `recorrido-sdr-guion.js` | Capítulos, tablas y guion. **Generados**: no se editan a mano |
| `sdr-datos.js`, `graficos-sdr.js` | Barrido S1 del banco y del emulador, y funciones de gráficos |
| `laboratorio-sdr.html`, `laboratorio-sdr*.js` | Analizador virtual del banco (los audios van embebidos en base64) |
| `analizador/` | Fotos del analizador de espectro y del montaje |
| `figuras/` | Figuras de los notebooks de los Labs 1 y 2 |
| `recuperacion/` | Audio y texto recuperados en el emulador |
| `registros/` | Resultados de los ensayos que lee el generador y que enlazan las fichas |
| `generador/` | Guion en markdown y el script que genera los capítulos |

## Regenerar los capítulos desde el guion

Los títulos de capítulos y secciones, las tablas y el texto de la vista de estudio salen de
`generador/guion_sdr_paso_a_paso.md` (cada `##` es un capítulo y cada `###` una sección; los
enlaces se escriben relativos a `generador/`). Después de editarlo, desde la raíz del repo:

```bash
uv run --group presentacion python presentacion/generador/generar_recorrido_sdr.py
```

Reescribe `recorrido-sdr-datos.js` y `recorrido-sdr-guion.js`, leyendo también los registros
de `registros/`.

## Verificar

```bash
node .claude/skills/presentacion-rober-orbitador/scripts/verificar_animacion.mjs
```

Solo necesita Node 18 o más nuevo. Revisa la sintaxis, el esquema de cada bloque y etapa,
dibuja todos los gráficos en varios tamaños, corre la simulación en vivo y comprueba que existan
los archivos locales que citan las páginas. Tiene que terminar en `OK`. Lo visual (que nada se
pise y todo entre en 1200×900) se revisa abriendo la página servida.

## Iterar con Claude Code

Abrí Claude Code en la raíz del repo y pedí cambios sobre el recorrido («agregá un paso a la
ficha de sincronización», «corregí la cifra de EVM del bloque de muestreo»…). La skill
`presentacion-rober-orbitador` (en `.claude/skills/`) se carga sola: explica la arquitectura,
de dónde sale cada cifra, las convenciones de estilo y cómo verificar.
