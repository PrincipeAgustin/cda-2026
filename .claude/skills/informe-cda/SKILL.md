---
name: informe-cda
description: Escribir, ampliar, corregir o maquetar los informes de Comunicación Digital Avanzada (Labs 1, 2 y 3 y el informe integral del enlace sobre el PlutoSDR) con el formato de la cátedra en Typst, con plantilla, figuras en matplotlib con el estilo del informe y un verificador. Usar siempre que se pida un informe, una sección, el marco teórico, la paquetización o el entramado «para el informe», un diagrama o gráfico para el informe, revisar la redacción o el formato, pasar algo «al formato del informe», actualizar cifras, la portada, la bibliografía o compilar el PDF, aunque no se nombre Typst ni la plantilla.
---

# Informe de CDA

Los informes de la cátedra comparten una identidad, la misma que tienen los de los Labs 2 y 3
y el informe integral del SDR:
- portada institucional y fuente Times (Liberation Serif) de 12 pt, con el texto justificado
  y sangría;
- títulos numerados y cada sección principal en página nueva;
- figuras y tablas en APA 7 (número en negrita y título en itálica arriba);
- citas autor-año.

`assets/plantilla/` tiene todo eso armado en Typst. La prioridad es **fidelidad de las cifras >
claridad pedagógica > estética**: el informe se defiende frente a la cátedra y cada número
tiene que poder sostenerse con este repositorio.

## Flujo de trabajo

1. **Dónde vive el informe.** La portada lleva los DNI, así que el informe completo se arma
   fuera de este repositorio público, en una carpeta privada. Para empezar uno nuevo, copiá
   `assets/plantilla/` a esa carpeta y completá `datos` en `informe.typ`. Si el pedido es
   solo una plantilla o un ejemplo para este repo, dejá `none` en los DNI.

2. **Planificá la estructura antes de escribir.** Partí de `references/estructura.md`, que
   tiene el esqueleto de secciones y la lista de figuras por sección. Si el pedido enfatiza
   un tema (en el SDR, la paquetización y el entramado), ese tema lleva sección propia, una
   figura por concepto y un recuadro `#decision[…]` por cada elección de diseño.

3. **Conseguí las cifras en el repo, no de memoria.**
   - Parámetros: `src/cda/sdr/parametros.py` y el código de cada lab.
   - Resultados del banco y del emulador: `docs/04-sdr.md` y `presentacion/registros/`.
   - Labs: `docs/01…03`.

   Si una cifra no está en el repo, calculala con el código (`uv run python -c …`) o
   medila con el emulador, y decilo en el texto. No la inventes.

4. **Escribí con las reglas de `references/redaccion.md`.** Las que más se olvidan:
   - **Rayas.** Nada de rayas (—) en todo el informe, ni en el texto ni en las figuras ni en
     las referencias. Usá coma, paréntesis o dos puntos.
   - **Números.** Decimales con coma (`2,048 Mbit/s`); dentro de `$…$` van entre comillas
     (`$alpha = "0,35"$`) o Typst agrega un espacio. `scripts/comas.py` lo hace solo.
   - **Origen de cada cifra.** Distinguí siempre **teoría**, **emulador** y **banco**: cada
     cifra dice de dónde sale.
   - **Teoría primero.** La teoría va antes que la implementación, con ecuaciones numeradas
     que después se citan (`@ec:…`).
   - **Citas de figuras y tablas.** Cada una se cita en el texto antes de aparecer, y el
     texto dice qué muestra y con qué cifras.

5. **Figuras.** Hay una por script en `figuras/`, y todas importan `estilo.py` (detalle en
   `references/formato.md`):
   - salen en SVG con el texto convertido a trazos, de 16 cm de ancho, en serif de 9 pt,
     con coma decimal en los ejes (`eje_coma`);
   - en los diagramas, los bloques se colorean con `CAPA`, un color por capa de la cadena;
   - las semillas son fijas, para que las cifras del texto se reproduzcan;
   - en el texto se insertan con `#fig("nombre", [Título])`, y la etiqueta queda `fig:nombre`.

6. **Compilá y verificá.** Desde la carpeta del informe:
   ```bash
   uv run --project <ruta a cda-2026> --with typst python construir.py --figuras
   python <skill>/scripts/comas.py secciones/*.typ
   python <skill>/scripts/verificar_informe.py . --pdf salida/informe.pdf
   ```
   - `--borrador` dibuja un recuadro en lugar de cada figura que todavía falta.
   - El verificador tiene que dar `OK`. Revisa rayas, comas en fórmulas, figuras faltantes,
     de borrador o sin usar, figuras y tablas sin citar, DNI fuera de la portada, y «??» en
     el PDF.
   - Después mirá el PDF renderizado (abajo).

7. **Cerrá.** Contá qué cambió y de dónde salen las cifras nuevas.
   - Si el usuario pide «revisá…», reportá los hallazgos con una propuesta y no edites sin
     su aprobación.
   - Si pide un commit: mensaje en español, en imperativo y con el porqué.
   - En este repo solo van la skill y material sin datos personales; el informe con DNI va
     al repo privado.

## Revisión visual

El verificador no ve la maqueta. Renderizá las páginas en miniatura y miralas en grupos:

```bash
pdftoppm -r 45 -png salida/informe.pdf pg
uv run --no-project --with pillow python -c "
from PIL import Image;import glob
ims=[Image.open(f) for f in sorted(glob.glob('pg-*.png'))];w,h=ims[0].size
for k in range(0,len(ims),12):
  m=Image.new('RGB',(w*6,h*2),'white')
  [m.paste(im,((i%6)*w,(i//6)*h)) for i,im in enumerate(ims[k:k+12])];m.save(f'mont{k//12}.png')"
```

Qué mirar:
- huecos grandes antes de una figura (las figuras flotan con `placement: auto`; si una queda
  lejos de su texto, achicá `ancho:`);
- títulos de sección solos al pie de una página;
- tablas con columnas que parten palabras (ensanchá la columna);
- rótulos de figura ilegibles a tamaño real (ampliá esa página a `-r 110`);
- decimales con punto y sangrías raras después de una ecuación.
