"""Figura de ejemplo: guarda figuras/salida/ejemplo.svg con el estilo del informe."""

import numpy as np
from scipy.special import erfc

from estilo import ALTO, ANCHO, eje_coma, guardar, plt

ebn0 = np.linspace(0, 11, 200)
fig, ax = plt.subplots(figsize=(ANCHO * 0.8, ALTO))
ax.semilogy(ebn0, 0.5 * erfc(np.sqrt(10 ** (ebn0 / 10))), label="QPSK, teórica")
ax.set_xlabel(r"$E_b/N_0$ [dB]")
ax.set_ylabel("BER")
ax.set_ylim(1e-7, 1)
ax.legend()
eje_coma(ax, "x")
guardar(fig, "ejemplo")
