"""Compila el informe: figuras (opcional) y PDF.

    uv run --project <cda-2026> --with typst python construir.py                 # solo el PDF
    uv run --project <cda-2026> --with typst python construir.py --figuras       # regenera figuras
    uv run --project <cda-2026> --with typst python construir.py --borrador      # figuras faltantes como recuadro
    uv run --project <cda-2026> --with typst python construir.py --destino X.pdf

Typst viene del paquete `typst` de PyPI: no hace falta instalar nada en el sistema. Las figuras
son los scripts `figuras/*.py` (salvo `estilo.py`), que escriben SVG en `figuras/salida/`.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SALIDA_FIG = AQUI / "figuras" / "salida"
DESTINO = AQUI / "salida" / "informe.pdf"
FUENTES = ["/usr/share/fonts", str(Path.home() / ".local/share/fonts"), "C:/Windows/Fonts"]


def figuras_referidas() -> set[str]:
    nombres = set()
    for f in (AQUI / "secciones").glob("*.typ"):
        nombres |= set(re.findall(r'#fig\(\s*"([^"]+)"', f.read_text(encoding="utf-8")))
    return nombres


def marcar_faltantes() -> list[str]:
    faltan = sorted(n for n in figuras_referidas() if not (SALIDA_FIG / f"{n}.svg").exists())
    SALIDA_FIG.mkdir(parents=True, exist_ok=True)
    for n in faltan:
        (SALIDA_FIG / f"{n}.svg").write_text(
            '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200">'
            '<rect x="1" y="1" width="598" height="198" fill="#fafafa" stroke="#999" stroke-dasharray="6 4"/>'
            f'<text x="300" y="105" text-anchor="middle" font-size="20" fill="#999">pendiente: {n}</text></svg>',
            encoding="utf-8")
    return faltan


def main() -> None:
    args = sys.argv[1:]
    destino = Path(args[args.index("--destino") + 1]).resolve() if "--destino" in args else DESTINO
    if "--figuras" in args:
        for script in sorted((AQUI / "figuras").glob("*.py")):
            if script.name != "estilo.py":
                subprocess.run([sys.executable, str(script)], check=True, cwd=script.parent)
    if "--borrador" in args:
        faltan = marcar_faltantes()
        if faltan:
            print("figuras pendientes:", ", ".join(faltan))
    import typst

    destino.parent.mkdir(parents=True, exist_ok=True)
    typst.compile(str(AQUI / "informe.typ"), output=str(destino), root=str(AQUI),
                  font_paths=[f for f in FUENTES if Path(f).is_dir()])
    print(destino)


if __name__ == "__main__":
    main()
