"""Estilo común de las figuras del informe de CDA.

Todas las figuras se guardan como SVG (texto convertido a trazos) en ``figuras/salida/``
con ``guardar(fig, "nombre")``. El ancho útil de la página es 16 cm: ``ANCHO`` en pulgadas.
Tipografía serif (Liberation Serif, métrica de Times) y fórmulas en STIX, para que las
figuras lean igual que el cuerpo del informe.
"""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

SALIDA = Path(__file__).resolve().parent / "salida"
SALIDA.mkdir(exist_ok=True)

ANCHO = 16 / 2.54          # pulgadas: ancho completo de la caja de texto
ALTO = ANCHO * 0.45        # alto por defecto de una figura de una fila

# Paleta sobria y distinguible en escala de grises.
AZUL = "#1f4e79"
NARANJA = "#c55a11"
VERDE = "#38761d"
ROJO = "#a61c1c"
GRIS = "#7f7f7f"
GRIS_CLARO = "#d9d9d9"
VIOLETA = "#5b3f8c"
CICLO = [AZUL, NARANJA, VERDE, ROJO, VIOLETA, GRIS]

# Colores de relleno para bloques de diagramas (uno por "capa" de la cadena).
CAPA = {
    "fuente": "#e8eef6",      # Lab 1
    "enlace": "#fbe9dc",      # capa de enlace (paquetes)
    "fisica": "#e6f0e0",      # entramado y modulación (Lab 2 + preámbulos)
    "radio": "#eeeeee",       # Pluto / canal
    "receptor": "#efe8f6",    # receptor (Lab 3 + sincronización)
}

plt.rcParams.update({
    "font.family": "serif",
    "font.serif": ["Liberation Serif", "Times New Roman", "DejaVu Serif"],
    "mathtext.fontset": "stix",
    "font.size": 9,
    "axes.titlesize": 9.5,
    "axes.labelsize": 9,
    "legend.fontsize": 8,
    "xtick.labelsize": 8,
    "ytick.labelsize": 8,
    "axes.prop_cycle": matplotlib.cycler(color=CICLO),
    "axes.grid": True,
    "grid.color": "#e3e3e3",
    "grid.linewidth": 0.6,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.linewidth": 0.7,
    "lines.linewidth": 1.2,
    "legend.frameon": False,
    "figure.dpi": 150,
    "savefig.bbox": "tight",
    "savefig.pad_inches": 0.03,
    "svg.fonttype": "path",
    "axes.formatter.use_locale": False,
})


def coma(x: float, dec: int = 1) -> str:
    """Número con coma decimal (convención del informe)."""
    return f"{x:.{dec}f}".replace(".", ",")


def eje_coma(ax, eje: str = "both", dec: int | None = None) -> None:
    """Etiquetas de los ejes con coma decimal."""
    from matplotlib.ticker import FuncFormatter

    def fmt(v, _):
        if dec is None:
            s = f"{v:g}"
        else:
            s = f"{v:.{dec}f}"
        return s.replace(".", ",").replace("-", "−")

    if eje in ("x", "both"):
        ax.xaxis.set_major_formatter(FuncFormatter(fmt))
    if eje in ("y", "both"):
        ax.yaxis.set_major_formatter(FuncFormatter(fmt))


def guardar(fig, nombre: str) -> Path:
    destino = SALIDA / f"{nombre}.svg"
    fig.savefig(destino)
    plt.close(fig)
    return destino
