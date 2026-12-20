"""Detección de trama y CFO grueso con la métrica de Schmidl & Cox.

P(d) = Σ_{m<W} r*[d+m]·r[d+m+D]
R₁(d) = Σ |r[d+m]|²,  R(d) = Σ |r[d+m+D]|²
M(d) = |P(d)|² / (R₁(d)·R(d))  ≤ 1  (Cauchy–Schwarz)

Se normaliza con las dos ventanas (no con R²) para que M no supere 1 en los
flancos de potencia, y se anula donde no hay energía: el DC residual del GAP es
"periódico" con cualquier retardo y daría M ≈ 1 falso.

Sin ruido el plateau vale 1; con ruido ≈ (SNR/(SNR+1))² (0.64 a 6 dB).
"""

from __future__ import annotations

import numpy as np


def metrica_schmidl_cox(r: np.ndarray, d: int, w: int, gate: float = 0.25) -> tuple[np.ndarray, np.ndarray]:
    """Devuelve (M, P). M[i] y P[i] corresponden a la ventana que empieza en r[i]."""
    r = np.asarray(r, complex)
    uno = np.ones(w)
    P = np.convolve(np.conj(r[:-d]) * r[d:], uno, "valid")
    R1 = np.convolve(np.abs(r[:-d]) ** 2, uno, "valid")
    R = np.convolve(np.abs(r[d:]) ** 2, uno, "valid")
    M = np.abs(P) ** 2 / (R1 * R + 1e-12)
    M[R < gate * w * np.mean(np.abs(r) ** 2)] = 0
    return M, P


def plateaus(M: np.ndarray, umbral: float, min_run: int) -> list[tuple[int, int]]:
    """Corridas [inicio, fin) de M > umbral con largo ≥ min_run.

    El STF da un plateau largo (≈ STF − W − D muestras); flancos y ruido, picos cortos.
    """
    bordes = np.flatnonzero(np.diff(np.r_[0, (M > umbral).astype(np.int8), 0]))
    return [(int(a), int(b)) for a, b in bordes.reshape(-1, 2) if b - a >= min_run]


def cfo_grueso(P_d: complex, fs: float, d: int) -> float:
    """f̂₁ = ∠P(d̂)·fs/(2π·D), rango ±fs/(2D)."""
    return float(np.angle(P_d) * fs / (2 * np.pi * d))
