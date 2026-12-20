"""Lazo de Costas para QPSK (decisión dirigida), filtro de lazo PI.

e = sgn(I)·Q − sgn(Q)·I
θ = Bn/(ζ + 1/(4ζ)),  K1 = 4ζθ/(1+2ζθ+θ²),  K2 = 4θ²/(1+2ζθ+θ²)
(Rice, Digital Communications: A Discrete-Time Approach, apéndice C).

El detector es simétrico en los cuatro puntos (±1±j)/√2, así que sirve para el
mapeo Gray de los labs igual que para cualquier otra etiqueta.
"""

from __future__ import annotations

import numpy as np


def ganancias_lazo(bn: float, zeta: float = 0.707) -> tuple[float, float]:
    th = bn / (zeta + 1 / (4 * zeta))
    den = 1 + 2 * zeta * th + th**2
    return 4 * zeta * th / den, 4 * th**2 / den


def costas_qpsk(sym: np.ndarray, bn: float = 0.01, zeta: float = 0.707,
                devolver_fase: bool = False):
    k1, k2 = ganancias_lazo(bn, zeta)
    fase = integ = 0.0
    sym = np.asarray(sym, complex)
    out = np.empty_like(sym)
    fases = np.empty(len(sym))
    for i, s in enumerate(sym):
        y = s * np.exp(-1j * fase)
        out[i] = y
        fases[i] = fase
        e = np.sign(y.real) * y.imag - np.sign(y.imag) * y.real
        integ += k2 * e
        fase += k1 * e + integ
    return (out, fases) if devolver_fase else out
