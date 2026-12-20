"""Detección de mínima distancia (ML) y MAP; demapeo de bits.

``demapear_qpsk`` es el demapeo por signos, equivalente a ML con la tabla de
``cda.modulacion.tabla_qpsk``."""

from __future__ import annotations

import numpy as np


def detectar_simbolos(observaciones, constelacion, *, probabilidades=None,
                      varianza_eje=None):
    """Devuelve (simbolos_estimados, indices_en_constelacion).

    Sin probabilidades: ML, minima distancia euclidea.
    Con probabilidades: MAP, distancia^2/(2*sigma^2)-log(prior).
    En un empate exacto se elige el primer punto de la tabla.
    """
    z, c = np.asarray(observaciones), np.asarray(constelacion)
    if z.ndim != 1 or not len(z) or not np.isfinite(z).all():
        raise ValueError('Se requiere un vector no vacio de observaciones finitas.')
    if c.ndim != 1 or len(c) < 2 or not np.isfinite(c).all():
        raise ValueError('Se requiere una constelacion finita de al menos dos puntos.')
    if len(np.unique(c)) != len(c):
        raise ValueError('Los puntos de la constelacion deben ser distintos.')
    coste = np.abs(z[:, None]-c[None, :])**2
    if probabilidades is not None:
        pi = np.asarray(probabilidades, dtype=float)
        if pi.shape != c.shape or not np.isfinite(pi).all() or (pi < 0).any():
            raise ValueError('Las probabilidades deben ser finitas y no negativas, una por punto.')
        if not np.isclose(pi.sum(), 1, rtol=0, atol=1e-12):
            raise ValueError('Las probabilidades deben sumar uno.')
        if varianza_eje is None or not np.isscalar(varianza_eje) or not np.isfinite(varianza_eje) or varianza_eje <= 0:
            raise ValueError('MAP requiere una varianza por eje real finita y positiva.')
        logpi = np.full_like(pi, -np.inf)
        np.log(pi, out=logpi, where=pi > 0)
        coste = coste/(2*varianza_eje)-logpi
    indices = np.argmin(coste, axis=1)
    return c[indices], indices


def demapear_bits(indices_simbolos, etiquetas_bits):
    """Reemplaza cada indice por su fila de bits y serializa en ese orden."""
    ind, tabla = np.asarray(indices_simbolos), np.asarray(etiquetas_bits)
    if ind.ndim != 1 or not np.issubdtype(ind.dtype, np.integer):
        raise ValueError('Los indices deben ser un vector de enteros.')
    if tabla.ndim != 2 or tabla.shape[0] < 2 or tabla.shape[1] < 1:
        raise ValueError('Se requiere una tabla M por k de etiquetas binarias.')
    if not np.isin(tabla, [0, 1]).all() or len(np.unique(tabla, axis=0)) != len(tabla):
        raise ValueError('Las etiquetas deben ser binarias y distintas.')
    if ind.size and (ind.min() < 0 or ind.max() >= len(tabla)):
        raise ValueError('Indice de simbolo fuera de la tabla.')
    return tabla[ind].astype(np.uint8).reshape(-1)


def demapear_qpsk(z):
    """Decisión dura QPSK por signos con la convención de los labs.

    Primer bit = (Q < 0), segundo bit = (I < 0). Equivale a
    ``demapear_bits(detectar_simbolos(z, c)[1], etiquetas)`` con ``tabla_qpsk()``,
    incluidos los empates exactos sobre los ejes (I == 0 con Q < 0 se resuelve,
    como en el detector del Lab, hacia el punto -1-1j, segundo bit = 1). No valida
    la entrada ni exige que la escala sea la nominal: solo usa signos.
    """
    z = np.asarray(z).reshape(-1)
    b0 = z.imag < 0
    b1 = (z.real < 0) | ((z.real == 0) & (z.imag < 0))
    return np.column_stack([b0, b1]).astype(np.uint8).reshape(-1)
