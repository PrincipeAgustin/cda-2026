"""Genera los capítulos y los datos del recorrido SDR a partir del guion.

Lee `guion_sdr_paso_a_paso.md` (al lado de este archivo) y los registros de `presentacion/registros/`,
y escribe en `presentacion/`:

- `recorrido-sdr-datos.js` (`RECORRIDO_SDR`): títulos de capítulos y secciones, tablas del guion y
  resultados de los barridos S2 y S7 y de la recuperación de archivos. Lo usan las dos vistas.
- `recorrido-sdr-guion.js` (`RECORRIDO_SDR_GUION`): el texto del guion en HTML, por capítulo y sección.
  Solo lo carga la vista de estudio (`recorrido-sdr-panel-estudio.html`).

Uso, desde la raíz del repositorio:

    uv run --group presentacion python presentacion/generador/generar_recorrido_sdr.py
"""

import json
import os
from pathlib import Path
import re

from markdown_it import MarkdownIt

AQUI = Path(__file__).resolve().parent
PRESENTACION = AQUI.parent
GUIA = AQUI / "guion_sdr_paso_a_paso.md"
REGISTROS = PRESENTACION / "registros"
MARKDOWN = MarkdownIt().enable("table")


def leer_json(path):
    return json.loads(path.read_text(), parse_constant=lambda _: None)


def relativo_a_presentacion(enlace):
    """Los enlaces del guion son relativos a esta carpeta; la página vive un nivel más arriba."""
    destino, _, ancla = enlace.group(1).partition("#")
    ruta = os.path.relpath(AQUI / destino, PRESENTACION).replace(os.sep, "/")
    return f"]({ruta}{'#' + ancla if ancla else ''})"


def renderizar_guion():
    texto = GUIA.read_text()
    capitulos = []
    for seccion in re.split(r"^## ", texto, flags=re.M)[1:]:
        titulo, cuerpo = seccion.split("\n", 1)
        cuerpo = re.sub(r"\]\((?!https?:|#)([^)\s]+)\)", relativo_a_presentacion, cuerpo)
        cuerpo = cuerpo.replace(r"\(", "$").replace(r"\)", "$")
        bloques = []
        for indice, parte in enumerate(re.split(r"^### ", cuerpo, flags=re.M)):
            if indice == 0:
                subtitulo, contenido = "", parte
            else:
                subtitulo, contenido = parte.split("\n", 1)
            if contenido.strip():
                bloques.append({"titulo": subtitulo, "html": MARKDOWN.render(contenido)})
        capitulos.append({"titulo": titulo, "bloques": bloques})
    return capitulos


def recuperacion(patron):
    return leer_json(max(REGISTROS.glob(patron)))


def escribir_js(nombre, variable, datos):
    (PRESENTACION / nombre).write_text(
        "// Generado por presentacion/generador/generar_recorrido_sdr.py.\n"
        + f"const {variable} = "
        + json.dumps(datos, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )


def main():
    recuperados = {}
    for nombre, emulacion, fisico in (
        ("audio10", "comparacion_audio_10s", "20261214_214900_audio_hw"),
        ("audio", "comparacion_audio_completo", "20261214_214944_audio_hw"),
        ("texto", "comparacion_texto", "20261214_214850_texto_hw"),
    ):
        recuperados[nombre] = [
            recuperacion(f"recuperado/{emulacion}/*/resumen.json"),
            recuperacion(f"recuperado/{fisico}/resumen.json"),
        ]

    capitulos = renderizar_guion()
    texto = []
    for capitulo in capitulos:
        texto.append([bloque["html"] for bloque in capitulo["bloques"]])
        for bloque in capitulo["bloques"]:
            html = bloque.pop("html")
            bloque["tablas"] = re.findall(r"<table>.*?</table>", html, flags=re.S)

    archivo = {
        "capitulos": capitulos,
        "s2": leer_json(REGISTROS / "s2_emulador.json")["resultados"],
        "forward": leer_json(REGISTROS / "s2_forward_emulador.json")["mediciones"],
        "s7": leer_json(REGISTROS / "s7_emulador.json")["resultados"],
        "recuperados": recuperados,
    }
    escribir_js("recorrido-sdr-datos.js", "RECORRIDO_SDR", archivo)
    escribir_js("recorrido-sdr-guion.js", "RECORRIDO_SDR_GUION", texto)


if __name__ == "__main__":
    main()
