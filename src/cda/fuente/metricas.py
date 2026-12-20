"""Métricas de fidelidad del audio y de estructura de una secuencia de bits."""

from __future__ import annotations

import math

import numpy as np


def fidelidad(referencia: np.ndarray, reconstruida: np.ndarray) -> dict:
    """ECM, SQNR, error absoluto medio y máximo de una reconstrucción."""
    x = np.asarray(referencia, dtype=np.float64)
    y = np.asarray(reconstruida, dtype=np.float64)
    if x.shape != y.shape or x.size == 0:
        raise ValueError("las señales deben ser no vacías y del mismo largo")
    e = x - y
    ecm = float(np.mean(e * e))
    ps = float(np.mean(x * x))
    if ecm == 0:
        sqnr = math.inf
    else:
        sqnr = -math.inf if ps == 0 else 10 * math.log10(ps / ecm)
    return dict(ecm=ecm, sqnr_db=sqnr, error_medio=float(np.mean(np.abs(e))),
                error_maximo=float(np.max(np.abs(e))), potencia_senal=ps)


def estadisticas_bits(bits: np.ndarray) -> dict:
    """Balance, entropías de orden 1 y 2, transiciones y racha más larga.

    Un receptor recupera el reloj de las transiciones y las rachas largas lo dejan sin referencia; un sesgo hacia un
    símbolo deja componente continua. Esto es lo que el aleatorizador tiene que corregir.
    """
    b = np.asarray(bits, dtype=np.uint8)
    if b.ndim != 1 or b.size == 0 or np.any(b > 1):
        raise ValueError("bits debe ser un vector no vacío de ceros y unos")
    n = int(b.size)
    unos = int(np.count_nonzero(b))
    p1 = unos / n
    h1 = -sum(p * math.log2(p) for p in (1 - p1, p1) if p)
    cambios = np.flatnonzero(b[1:] != b[:-1]) + 1
    racha = int(np.diff(np.r_[0, cambios, n]).max())
    if n > 1:
        pares = np.bincount((b[:-1] << 1) | b[1:], minlength=4)
        q = pares[pares > 0] / (n - 1)
        h2 = float(-np.sum(q * np.log2(q)))
    else:
        h2 = math.nan
    return dict(bits=n, unos=unos, p1=p1, sesgo=abs(p1 - 0.5), h1=h1, h2=h2,
                transiciones=int(cambios.size),
                tasa_transiciones=cambios.size / (n - 1) if n > 1 else math.nan, racha_maxima=racha)
