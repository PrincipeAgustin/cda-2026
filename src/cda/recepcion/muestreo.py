"""Selección explícita de observaciones a partir de sincronismo conocido.

No estima reloj, fase ni comienzo de trama: los supone conocidos. Con hardware
real el índice inicial lo provee ``cda.sdr``."""

from __future__ import annotations

import numpy as np


def seleccionar_observaciones(senal_filtrada, primer_indice, paso, cantidad,
                              desplazamiento=0):
    """Selecciona y[D+desplazamiento+m*paso], m=0,...,cantidad-1.

    Conserva exactamente la cantidad pedida o falla; no recorta ni rellena.
    Los indices se refieren al vector de convolucion completa, desde cero.
    Devuelve (observaciones, indices).
    """
    y = np.asarray(senal_filtrada)
    if y.ndim != 1 or len(y) == 0 or not np.isfinite(y).all():
        raise ValueError('Se requiere un vector de muestras finitas no vacio.')
    valores = [primer_indice, paso, cantidad, desplazamiento]
    if any(not isinstance(v, (int, np.integer)) or isinstance(v, (bool, np.bool_)) for v in valores):
        raise ValueError('Indices, paso, cantidad y desplazamiento deben ser enteros.')
    if paso <= 0 or cantidad <= 0:
        raise ValueError('Paso y cantidad deben ser positivos.')
    inicio = primer_indice+desplazamiento
    ultimo = inicio+(cantidad-1)*paso
    if inicio < 0 or ultimo >= len(y):
        raise ValueError('Las observaciones solicitadas exceden la señal disponible.')
    indices = inicio+np.arange(cantidad, dtype=np.int64)*paso
    return y[indices].copy(), indices
