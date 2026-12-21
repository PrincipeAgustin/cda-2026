// Funciones comunes a todas las secciones del informe.

// Figura desde las salidas de figuras/: fig("d04_trama_qpsk", [Título], ancho: 100%)
#let fig(nombre, titulo, ancho: 100%, nota: none, etiqueta: none) = [
  #figure(
    {
      image("/figuras/salida/" + nombre + ".svg", width: ancho)
      if nota != none {
        set par(first-line-indent: 0pt, justify: true, leading: 0.55em)
        align(left, text(size: 10pt)[#emph[Nota.] #nota])
      }
    },
    caption: titulo,
    kind: image,
    placement: auto,
  )#label(if etiqueta != none { etiqueta } else { "fig:" + nombre })
]

// Tabla con encabezado sombreado y filetes arriba y abajo (mismo criterio que los Labs).
#let tabla(columnas, ..celdas, alinear: auto) = table(
  columns: columnas,
  align: alinear,
  fill: (_, y) => if y == 0 { luma(238) },
  table.hline(stroke: 0.8pt),
  ..celdas.pos().slice(0, columnas.len()).map(c => strong(c)),
  table.hline(stroke: 0.5pt),
  ..celdas.pos().slice(columnas.len()),
  table.hline(stroke: 0.6pt),
)

#let nota(cuerpo) = block(above: 0.4em, below: 1em, {
  set par(first-line-indent: 0pt, leading: 0.55em)
  text(size: 10pt)[#emph[Nota.] #cuerpo]
})

// Recuadro para resumir una decisión de diseño.
#let decision(cuerpo) = block(
  width: 100%, inset: (x: 10pt, y: 8pt), stroke: (left: 2pt + rgb("#1f4e79")),
  fill: rgb("#f3f6fa"), above: 1em, below: 1em,
  { set par(first-line-indent: 0pt, leading: 0.6em); cuerpo },
)

