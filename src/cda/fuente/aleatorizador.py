"""Aleatorizador aditivo: XOR de los bits con una secuencia pseudoaleatoria (PN).

Dos generadores, ambos con estado inicial de unos y reiniciados en cada llamada:

    pn15      x^4 + x + 1                        período 15
    ccsds255  x^8 + x^6 + x^4 + x^3 + x^2 + x + 1  período 255 (CCSDS 211.2-B-3, §3.4.5)

Aplicar la misma secuencia dos veces devuelve los bits originales, y un bit erróneo en el canal sigue siendo un solo
bit erróneo después de desaleatorizar: el aleatorizador aditivo no multiplica errores.
"""

from __future__ import annotations

from typing import Literal

import numpy as np

Secuencia = Literal["ninguna", "pn15", "ccsds255"]

# s[n + grado] = XOR de s[n + t] para t en tomas; índices desde el bit más antiguo.
_GENERADORES: dict[str, tuple[int, tuple[int, ...], int]] = {
    "pn15": (4, (0, 1), 15),
    "ccsds255": (8, (0, 1, 2, 3, 4, 6), 255),
}


def _periodo(nombre: str) -> np.ndarray:
    grado, tomas, largo = _GENERADORES[nombre]
    s = np.ones(largo, dtype=np.uint8)
    for n in range(grado, largo):
        bit = 0
        for t in tomas:
            bit ^= int(s[n - grado + t])
        s[n] = bit
    return s


def secuencia_pn(nombre: str, largo: int) -> np.ndarray:
    """Primeros ``largo`` bits del generador ``nombre``."""
    if nombre not in _GENERADORES:
        raise ValueError(f"generador PN desconocido: {nombre!r}")
    if isinstance(largo, (bool, np.bool_)) or not isinstance(largo, (int, np.integer)) or largo < 0:
        raise ValueError("largo debe ser un entero no negativo")
    periodo = _periodo(nombre)
    return np.tile(periodo, -(-largo // periodo.size))[:largo].copy()


def aleatorizar(bits: np.ndarray, secuencia: Secuencia = "ccsds255") -> np.ndarray:
    """XOR con la secuencia (o copia, con ``"ninguna"``). Es su propia inversa."""
    if secuencia != "ninguna" and secuencia not in _GENERADORES:
        raise ValueError(f"secuencia desconocida: {secuencia!r}")
    b = np.asarray(bits)
    if b.ndim != 1 or b.dtype.kind not in "biu" or np.any(b < 0) or np.any(b > 1):
        raise ValueError("bits debe ser un vector de ceros y unos")
    b = b.astype(np.uint8, copy=True)
    if secuencia == "ninguna":
        return b
    return np.bitwise_xor(b, secuencia_pn(secuencia, b.size))
