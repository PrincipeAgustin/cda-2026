"""Revisa un informe hecho con la plantilla de la skill informe-cda.

    python verificar_informe.py <carpeta del informe> [--pdf informe.pdf]

Busca lo que la compilación no detecta: rayas (—), figuras pendientes, faltantes o sin usar,
decimales con punto en el texto, comas sin comillas dentro de fórmulas, figuras, tablas y
ecuaciones sin citar, y DNI en el texto. Con --pdf además revisa el PDF compilado (rayas y
«??» de referencias). Sale con código 1 si encuentra errores; los avisos no cortan.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

errores: list[str] = []
avisos: list[str] = []


def sin_codigo(s: str) -> str:
    """Quita comentarios, bloques `código` y URLs para no dar falsos positivos."""
    s = re.sub(r"//[^\n]*", "", s)
    s = re.sub(r"`[^`]*`", "", s)
    return re.sub(r"https?://\S+", "", s)


def main() -> None:
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    raiz = Path(args[0]).resolve()
    secciones = sorted((raiz / "secciones").glob("*.typ"))
    textos = {f.name: f.read_text(encoding="utf-8") for f in [raiz / "informe.typ", *secciones]}
    todo = "\n".join(textos.values())

    for nombre, s in textos.items():
        for n, linea in enumerate(s.splitlines(), 1):
            limpia = sin_codigo(linea)
            if "—" in limpia or re.search(r"(?<!-)---(?!-)", limpia):
                errores.append(f"{nombre}:{n}: raya (—); reescribí con coma, paréntesis o dos puntos")
            for f in re.findall(r"\$[^$]*\$", limpia):
                if re.search(r'(?<!")\d+,\d+(?!")', f):
                    errores.append(f"{nombre}:{n}: decimal sin comillas en fórmula {f!r} (corré comas.py)")
            fuera = re.sub(r'\$[^$]*\$|"[^"]*"|§\s*[\d.]+', "", limpia)
            for m in [] if nombre == "informe.typ" else re.findall(r"(?<![\w.\-/])\d+\.\d+(?![\w.\-])", fuera):
                avisos.append(f"{nombre}:{n}: ¿decimal con punto? {m!r}")
            if re.search(r"DNI\s*\d", limpia) and nombre != "informe.typ":
                errores.append(f"{nombre}:{n}: DNI en el cuerpo del informe")
        if nombre == "informe.typ" and re.search(r"DNI\s*\d", sin_codigo(s)):
            avisos.append("informe.typ: la portada tiene DNI; no la subas al repositorio público")

    usadas = set(re.findall(r'#fig\(\s*"([^"]+)"', todo))
    salida = raiz / "figuras" / "salida"
    hechas = {p.stem for p in salida.glob("*.svg")} if salida.is_dir() else set()
    for n in sorted(usadas - hechas):
        errores.append(f"figura faltante: figuras/salida/{n}.svg")
    for n in sorted(hechas - usadas):
        avisos.append(f"figura generada y sin usar: {n}")
    for p in sorted(salida.glob("*.svg")) if salida.is_dir() else []:
        if "pendiente:" in p.read_text(encoding="utf-8", errors="ignore"):
            errores.append(f"figura de borrador: {p.name}")

    etiquetas = set(re.findall(r"<((?:fig|tab|ec|sec):[\w\-]+)>", todo))
    etiquetas |= {f"fig:{n}" for n in usadas}
    citadas = set(re.findall(r"@((?:fig|tab|ec|sec):[\w\-]+)", todo))
    for e in sorted(etiquetas - citadas):
        if e.startswith(("fig:", "tab:")):
            avisos.append(f"{e} no se cita en el texto (APA: toda figura y tabla se cita antes de aparecer)")

    if "--pdf" in args:
        pdf = Path(args[args.index("--pdf") + 1])
        try:
            texto = subprocess.run(["pdftotext", str(pdf), "-"], capture_output=True, text=True,
                                   check=True).stdout
            if "—" in texto:
                errores.append(f"{pdf.name}: el PDF tiene rayas (—)")
            if "??" in texto:
                errores.append(f"{pdf.name}: el PDF tiene «??» (referencia rota)")
        except OSError:
            avisos.append("falta pdftotext (poppler-utils): no revisé el PDF")
        except subprocess.CalledProcessError:
            errores.append(f"no pude leer {pdf}: ¿compiló?")

    for a in avisos:
        print("aviso:", a)
    for e in errores:
        print("ERROR:", e)
    print("OK" if not errores else f"{len(errores)} error(es)")
    sys.exit(1 if errores else 0)


if __name__ == "__main__":
    main()
