# Formato del informe

## Archivos de la plantilla

| Archivo | Qué tiene |
|---|---|
| `informe.typ` | `datos` de la portada, página, fuentes, títulos, estilo APA de figuras y tablas, portada, resumen, índice y la lista de `#include` de secciones |
| `comun.typ` | `fig`, `tabla`, `nota` y `decision` |
| `secciones/NN-nombre.typ` | una sección principal por archivo; todas empiezan con `#import "/comun.typ": *` |
| `figuras/estilo.py` | estilo de matplotlib, paleta, `coma`, `eje_coma` y `guardar` |
| `figuras/*.py` | un script por figura o por familia de figuras; escriben en `figuras/salida/` |
| `construir.py` | corre las figuras (`--figuras`), marca las faltantes (`--borrador`) y compila con Typst |

Typst se usa desde PyPI (`uv run --with typst`), así que no hace falta instalarlo. Las fuentes:
- **Liberation Serif**, que tiene la métrica de Times, para el texto;
- **STIX Two Math** para las fórmulas.

Si una falta, Typst cae en Times New Roman o en New Computer Modern Math, pero el aspecto
cambia: instalá los paquetes `liberation-serif-fonts` y `stix-fonts` (o los equivalentes de tu
sistema).

## Página y texto

- **Página.** Carta, con márgenes de 2,54 cm y el número de página arriba a la derecha.
- **Texto.** 12 pt, justificado, interlineado de 0,78 em y sangría de 1,27 cm en la primera
  línea. Después de una ecuación en bloque no hay sangría, porque el párrafo continúa.
- **Títulos.**
  - Nivel 1: 14 pt en negrita, numerado («3 Problema…») y **siempre en página nueva**.
  - Nivel 2: 12 pt en negrita («3.1 …»).
  - Nivel 3: negrita itálica, sin número.
- **Orden fijo:** portada, «Resumen y alcance» (sin número), «Contenido» (índice hasta nivel
  2), las secciones y al final «Referencias» (sin número).

## Figuras y tablas (APA 7)

El rótulo va arriba, en dos líneas: **Figura N** en negrita y debajo el título en itálica. La
nota va abajo, en 10 pt, y empieza con *Nota.* en itálica.

```typst
#fig("g06_ber", [BER del enlace completo en el emulador frente a la teoría],
  ancho: 90%, nota: [Barras: intervalo del 95 % de Wilson.])

#figure(
  tabla((2.4cm, 1.8cm, 1fr), alinear: (left, center, center),
    [Módem], [TX], [$E_b slash N_0$ medida],
    [QPSK], [$-20$ dB], [26,3 dB]),
  caption: [Título de la tabla],
  kind: table,
) <tab:banco>
#nota[De dónde salen los datos de la tabla.]
```

- Las figuras flotan (`placement: auto`), así que el texto las cita por número y nunca dice
  «la figura de abajo».
- En `tabla`, la primera fila es el encabezado, sombreado y con filetes arriba y abajo. El
  cuerpo de la tabla va en 10 pt.
- `#decision[*Título.* texto]` es un recuadro con filete azul a la izquierda. Se usa para
  una decisión de diseño y su justificación, con cifras.

## Etiquetas y citas cruzadas

| Tipo | Etiqueta | Se cita como |
|---|---|---|
| Sección | `= Título <sec:enlace>` | `@sec:enlace` → «Sección 4» |
| Ecuación | `$ … $ <ec:crc>` | `@ec:crc` → «ecuación 12» |
| Figura | automática con `#fig("nombre", …)` | `@fig:nombre` → «Figura 7» |
| Tabla | `) <tab:campos>` | `@tab:campos` → «Tabla 2» |

Typst corta la compilación si una etiqueta no existe. El verificador avisa cuando una figura
o una tabla no se cita en el texto.

## Fórmulas

La sintaxis es la de Typst, no LaTeX:
- `E_b slash N_0` en línea;
- `frac(a, b)` o `a / b` en bloque;
- `plus.minus`, `approx`, `dot`, `arg`, `abs(x)`, `sum_(n=0)^(N-1)`.

Los decimales con coma van entre comillas: `$"0,35"$`. Las unidades van como texto:
`$"8,192 MHz"$` o la cifra en el texto y la unidad afuera. Toda ecuación en bloque lleva
número; se cita la que se usa después.

## Figuras con `estilo.py`

- **Medidas.** `ANCHO` es 16 cm (en pulgadas) y `ALTO = 0,45 · ANCHO`. Una figura de media
  página usa `figsize=(ANCHO, ANCHO * 0.7)`.
- **Tipografía.** Serif de 9 pt para el texto y STIX para mathtext (`r"$E_b/N_0$"`). Los SVG
  llevan el texto convertido a trazos, así que no dependen de las fuentes del lector.
- **Paleta.** `AZUL`, `NARANJA`, `VERDE`, `ROJO`, `VIOLETA` y `GRIS`, que se distinguen
  también en escala de grises. En los diagramas, `CAPA[...]` colorea los bloques por capa:
  fuente (Lab 1), enlace (paquetes), física (Lab 2 y preámbulos), radio y receptor (Lab 3 y
  sincronización).
- **Ejes y paneles.** Los ejes van con coma decimal (`eje_coma(ax, "x")`). Los paneles se
  rotulan «(a)», «(b)»… y el texto los cita así.
- **Diagramas.** Son de bloques en matplotlib (cajas, flechas y llaves), sin herramientas
  externas.
  - Las ramas que corren en paralelo en el código se dibujan en paralelo.
  - Los números de los rótulos se leen de los parámetros del código, no se tipean.
  - Si un elemento es ilustrativo (un ancho, una forma), el rótulo lo dice.
- **Gráficos de datos.** Llevan semillas fijas.
  - Cada BER medida lleva un intervalo de confianza: Wilson, o la cota 3/N cuando no hubo
    errores.
  - La curva teórica se dibuja con línea y la medida con marcadores.
  - Los datos del emulador y los del banco nunca se mezclan sin rótulo.
