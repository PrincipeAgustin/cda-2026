"""Cuantización mid-rise uniforme y con compresión ley μ.

Los tres cuantizadores reparten 2^b intervalos iguales sobre una variable en [0, 1) y reconstruyen en el centro del
intervalo. Difieren en la transformación previa:

    uniforme    v = (x + 1) / 2
    μ bipolar   v = (F(x) + 1) / 2,  F(x) = sgn(x)·ln(1 + μ|x|) / ln(1 + μ)   (compresión simétrica)
    μ unipolar  v = ln(1 + μ·(x + 1)/2) / ln(1 + μ)                        (comprime cerca de x = −1)

Con μ = 0 las dos variantes μ son exactamente la uniforme.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

import numpy as np


class Cuantizador(StrEnum):
    UNIFORME = "uniforme"
    MU_BIPOLAR = "mu_bipolar"
    MU_UNIPOLAR = "mu_unipolar"


@dataclass(frozen=True)
class SenalCuantizada:
    indices: np.ndarray
    reconstruida: np.ndarray
    bits: int
    tipo: Cuantizador
    mu: float


def _validar(bits: int, mu: float) -> None:
    if not 1 <= bits <= 24:
        raise ValueError("bits debe estar entre 1 y 24")
    if mu < 0:
        raise ValueError("mu no puede ser negativo")


def _comprimir(x: np.ndarray, tipo: Cuantizador, mu: float) -> np.ndarray:
    if tipo is Cuantizador.UNIFORME or mu == 0:
        return (x + 1) / 2
    if tipo is Cuantizador.MU_BIPOLAR:
        return (np.sign(x) * np.log1p(mu * np.abs(x)) / np.log1p(mu) + 1) / 2
    return np.log1p(mu * ((x + 1) / 2)) / np.log1p(mu)


def _expandir(v: np.ndarray, tipo: Cuantizador, mu: float) -> np.ndarray:
    if tipo is Cuantizador.UNIFORME or mu == 0:
        return 2 * v - 1
    if tipo is Cuantizador.MU_BIPOLAR:
        y = 2 * v - 1
        return np.sign(y) * np.expm1(np.abs(y) * np.log1p(mu)) / mu
    return 2 * np.expm1(v * np.log1p(mu)) / mu - 1


def cuantizar(x: np.ndarray, bits: int, tipo: Cuantizador | str = Cuantizador.UNIFORME,
              mu: float = 0) -> SenalCuantizada:
    """Índices de 0 a 2^bits − 1 y valores reconstruidos en [-1, 1]."""
    tipo = Cuantizador(tipo)
    _validar(bits, mu)
    x = np.asarray(x, dtype=np.float64)
    if x.ndim != 1 or x.size == 0:
        raise ValueError("x debe ser un vector no vacío")
    x = np.clip(x, -1.0, np.nextafter(1.0, 0.0))
    niveles = 1 << bits
    indices = np.minimum(np.floor(_comprimir(x, tipo, mu) * niveles).astype(np.uint32), niveles - 1)
    return SenalCuantizada(indices, reconstruir(indices, bits, tipo, mu), bits, tipo, mu)


def reconstruir(indices: np.ndarray, bits: int, tipo: Cuantizador | str = Cuantizador.UNIFORME,
                mu: float = 0) -> np.ndarray:
    """Lado receptor: centro del intervalo de cada índice, expandido."""
    tipo = Cuantizador(tipo)
    _validar(bits, mu)
    niveles = 1 << bits
    idx = np.asarray(indices)
    if idx.ndim != 1 or idx.dtype.kind not in "iu" or np.any(idx < 0) or np.any(idx >= niveles):
        raise ValueError(f"indices debe ser un vector de enteros en [0, {niveles - 1}]")
    return _expandir((idx.astype(np.float64) + 0.5) / niveles, tipo, mu)


def _validar_bits(b: np.ndarray) -> np.ndarray:
    b = np.asarray(b)
    if b.ndim != 1 or b.dtype.kind not in "biu" or np.any(b < 0) or np.any(b > 1):
        raise ValueError("bits debe ser un vector de ceros y unos")
    return b


def indices_a_bits(indices: np.ndarray, bits: int) -> np.ndarray:
    """Serializa cada índice en ``bits`` bits, el más significativo primero."""
    v = np.asarray(indices, dtype=np.uint32).reshape(-1, 1)
    desplazamientos = np.arange(bits - 1, -1, -1, dtype=np.uint32)
    return ((v >> desplazamientos) & 1).astype(np.uint8).reshape(-1)


def bits_a_indices(b: np.ndarray, bits: int) -> np.ndarray:
    """Inversa de ``indices_a_bits``. La cantidad de bits debe ser múltiplo de ``bits``."""
    if not 1 <= bits <= 24:
        raise ValueError("bits debe estar entre 1 y 24")
    b = _validar_bits(b)
    if b.size % bits:
        raise ValueError("la cantidad de bits debe ser múltiplo de los bits por muestra")
    pesos = np.uint32(1) << np.arange(bits - 1, -1, -1, dtype=np.uint32)
    return b.astype(np.uint32).reshape(-1, bits) @ pesos
