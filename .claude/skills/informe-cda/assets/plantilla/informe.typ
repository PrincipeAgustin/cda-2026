// Plantilla del informe de CDA: misma identidad que los informes de los Labs 1 a 3 y del SDR.
// Portada institucional, Times (Liberation Serif, de igual métrica), 12 pt, texto justificado
// con sangría, títulos numerados, cada sección principal en página nueva, figuras y tablas con
// número en negrita y título en itálica arriba (APA 7). Se compila con `construir.py`.
//
// Completá `datos` y la lista de secciones. Los DNI van solo en copias privadas: no subas
// este archivo con DNI al repositorio público.

#let datos = (
  titulo: [Título del informe\ en una o dos líneas],
  titulo-plano: "Título del informe en una o dos líneas",
  trabajo: [Informe del Laboratorio N],
  alumnos: (
    // ("Apellido, Nombre", "DNI 00.000.000"),  // el DNI es opcional
    ("Apellido, Nombre", none),
  ),
  fecha: [1 de enero de 2027],
  logo: none,  // p. ej. "logo_institucional.jpg", copiado junto a este archivo
)

#set document(title: datos.titulo-plano, author: datos.alumnos.map(a => a.at(0)))
#set page(
  paper: "us-letter",
  margin: (x: 2.54cm, top: 2.54cm, bottom: 2.54cm),
  header: context align(right, text(size: 11pt, counter(page).display())),
)
#set text(font: ("Liberation Serif", "Times New Roman"), size: 12pt, lang: "es", region: "AR", hyphenate: true)
#set par(justify: true, leading: 0.78em, spacing: 0.95em, first-line-indent: (amount: 1.27cm, all: false))
#show math.equation: set text(font: ("STIX Two Math", "New Computer Modern Math"))
#set math.equation(numbering: "(1)", supplement: [ecuación])
#show math.equation.where(block: true): set block(spacing: 1.1em)

// ---------------------------------------------------------------- títulos
#set heading(numbering: "1.1")
#show heading: set par(first-line-indent: 0pt, justify: false)
#show heading.where(level: 1): it => {
  pagebreak(weak: true)
  set text(size: 14pt, weight: "bold")
  block(above: 0pt, below: 1.1em, {
    if it.numbering != none { counter(heading).display(it.numbering); h(0.6em) }
    it.body
  })
}
#show heading.where(level: 2): it => {
  set text(size: 12pt, weight: "bold")
  block(above: 1.5em, below: 0.9em, sticky: true, {
    counter(heading).display(it.numbering); h(0.6em); it.body
  })
}
#show heading.where(level: 3): it => {
  set text(size: 12pt, weight: "bold", style: "italic")
  block(above: 1.2em, below: 0.7em, sticky: true, it.body)
}

// ---------------------------------------------------------------- figuras y tablas (APA 7)
#show figure.where(kind: table): set figure(supplement: [Tabla])
#show figure.where(kind: image): set figure(supplement: [Figura])
#show figure: it => block(width: 100%, breakable: false, above: 1.3em, below: 1.3em, {
  set par(first-line-indent: 0pt, justify: false, leading: 0.55em)
  set align(left)
  text(weight: "bold", [#it.supplement #it.counter.display(it.numbering)])
  linebreak()
  text(style: "italic", it.caption.body)
  v(0.45em)
  align(center, it.body)
})
#set table(stroke: none, inset: (x: 5pt, y: 4pt))
#show table: set text(size: 10pt)
#show table: set par(justify: false, leading: 0.5em, first-line-indent: 0pt)

#import "comun.typ": *

// ---------------------------------------------------------------- portada
#page(header: context align(right, text(size: 11pt, "1")))[
  #set par(first-line-indent: 0pt, justify: false)
  #v(0.4cm)
  #if datos.logo != none { align(center, image(datos.logo, width: 3.9cm)) }
  #v(0.7cm)
  #align(center)[Universidad Nacional de Río Cuarto\ Facultad de Ingeniería]
  #v(1.6cm)
  #align(center, text(size: 20pt, datos.titulo))
  #v(2.1cm)
  Cátedra: Comunicación Digital Avanzada

  #v(0.3em)
  Trabajo: #datos.trabajo

  #v(0.3em)
  Alumnos:
  #list(indent: 1.2em, marker: [•],
    ..datos.alumnos.map(a => if a.at(1) == none [#a.at(0)] else [#a.at(0). #a.at(1)]))

  #v(0.3em)
  Fecha: #datos.fecha
]

#include "secciones/00-resumen.typ"

// ---------------------------------------------------------------- contenido
#page[
  #set par(first-line-indent: 0pt)
  #text(size: 14pt, weight: "bold")[Contenido]
  #v(0.6em)
  #show outline.entry.where(level: 1): set block(above: 0.9em)
  #outline(title: none, depth: 2, indent: 1.4em)
]

#include "secciones/01-ejemplo.typ"
#include "secciones/99-referencias.typ"
