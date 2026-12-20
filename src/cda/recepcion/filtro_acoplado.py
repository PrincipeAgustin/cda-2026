"""Filtro acoplado y análisis temporal para el receptor QPSK."""

from __future__ import annotations

import numpy as np


def filtro_acoplado(pulso):
    """h[n] = p*[N-1-n]."""
    p = np.asarray(pulso)
    if p.ndim != 1 or len(p) == 0 or not np.isfinite(p).all():
        raise ValueError('El pulso debe ser un vector finito no vacio.')
    if np.vdot(p, p).real <= 0:
        raise ValueError('El pulso debe tener energia positiva.')
    return np.conj(p[::-1]).copy()


def filtrar_completo(senal, h):
    """Convolución completa (largo len(senal) + len(h) - 1)."""
    x, h = np.asarray(senal), np.asarray(h)
    if x.ndim != 1 or h.ndim != 1 or not len(x) or not len(h):
        raise ValueError('Senal y filtro deben ser vectores no vacios.')
    if not np.isfinite(x).all() or not np.isfinite(h).all():
        raise ValueError('Senal y filtro deben ser finitos.')
    return np.convolve(x, h, mode='full')


def analizar_pulso(pulso, periodo_muestras):
    """Cascada pulso * filtro acoplado, centro, energía e ISI en múltiplos del período."""
    p = np.asarray(pulso)
    if not isinstance(periodo_muestras, (int, np.integer)) or periodo_muestras <= 0:
        raise ValueError('El periodo debe ser un entero positivo.')
    h = filtro_acoplado(p)
    g = filtrar_completo(p, h)
    centro = len(p)-1
    energia = float(np.vdot(p, p).real)
    indices = np.arange(centro % periodo_muestras, len(g), periodo_muestras)
    vecinos = indices[indices != centro]
    relativos = g[vecinos]/g[centro]
    return dict(h=h, cascada=g, centro=centro, energia=energia,
                indices_vecinos=vecinos, coeficientes_vecinos=relativos,
                isi_max_fraccion=float(np.max(np.abs(relativos))) if len(relativos) else 0.0,
                isi_suma_fraccion=float(np.sum(np.abs(relativos))))
