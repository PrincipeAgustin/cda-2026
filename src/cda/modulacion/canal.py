"""Canal selectivo conocido de dos trayectos (eco).

Valores por defecto (``P_CANAL``):
eco de amplitud 0.20, fase 0 y retardo Tb/2 del audio (Rb = 2.048 Mbit/s).

    H(f) = 1 + a1 e^{j fase} e^{-j 2 pi f tau}
    h[n] = delta[n] + a1 e^{j fase} delta[n - n1],   n1 = round(tau fs)
"""

from __future__ import annotations

import numpy as np

P_CANAL = {
    "amplitud_eco": 0.20,                  # a1 relativo al trayecto directo
    "fase_eco_rad": 0.0,
    "retardo_s": 0.5 / 2_048_000,          # τ = Tb/2 del audio del Lab 2
}


def canal_respuesta(f, a1=None, fase=None, tau=None):
    """H(f) del canal de dos trayectos; parámetros ausentes toman ``P_CANAL``."""
    a1 = P_CANAL["amplitud_eco"] if a1 is None else a1
    fase = P_CANAL["fase_eco_rad"] if fase is None else fase
    tau = P_CANAL["retardo_s"] if tau is None else tau
    return 1 + a1 * np.exp(1j * fase - 2j * np.pi * f * tau)


def canal_discreto(fs, a1=None, fase=None, tau=None, *, retardo_muestras=None):
    """h[n] = delta[n] + a1 e^{j fase} delta[n - n1]  (n1 entero en la malla fs).

    ``retardo_muestras`` (agregado) fija n1 directamente e ignora ``tau``. Con el
    ``tau`` por defecto (244 ns) y fs = 1 MSps resulta n1 = 0: el eco se suma al
    trayecto directo (h = [1.2]) y el canal deja de ser selectivo.
    """
    a1 = P_CANAL["amplitud_eco"] if a1 is None else a1
    fase = P_CANAL["fase_eco_rad"] if fase is None else fase
    tau = P_CANAL["retardo_s"] if tau is None else tau
    n1 = int(round(tau * fs)) if retardo_muestras is None else int(retardo_muestras)
    if n1 < 0:
        raise ValueError("El retardo del eco debe ser no negativo.")
    h = np.zeros(n1 + 1, dtype=complex)
    h[0] = 1
    h[n1] += a1 * np.exp(1j * fase)
    return h


def aplicar_canal(x, h):
    """r[n] = (x * h)[n], convolución completa (largo len(x) + len(h) - 1)."""
    return np.convolve(np.asarray(x), np.asarray(h), mode="full")
