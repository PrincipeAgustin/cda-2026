"""La fuente del enlace tal como quedó decidida en el Lab 1.

    audio  48 kHz → 16 kHz → ley μ bipolar (μ = 9) de 16 bits → índices MSB primero → CCSDS-255
    texto  bytes del parche → bits MSB primero → CCSDS-255

Las funciones ``bits_a_*`` son el lado receptor. Los parámetros se pueden cambiar para comparar alternativas.
"""

from __future__ import annotations

import numpy as np

from .. import datos
from .aleatorizador import Secuencia, aleatorizar
from .audio import leer_wav, remuestrear
from .cuantizacion import Cuantizador, bits_a_indices, cuantizar, indices_a_bits, reconstruir

FS_AUDIO = 16_000
BITS_MUESTRA = 16
CUANTIZADOR = Cuantizador.MU_BIPOLAR
MU = 9
SECUENCIA: Secuencia = "ccsds255"


def audio_a_bits(x: np.ndarray, bits: int = BITS_MUESTRA, tipo: Cuantizador | str = CUANTIZADOR,
                 mu: float = MU, secuencia: Secuencia = SECUENCIA) -> np.ndarray:
    """Cuantiza, serializa y aleatoriza: ``bits`` bits por muestra."""
    return aleatorizar(indices_a_bits(cuantizar(x, bits, tipo, mu).indices, bits), secuencia)


def bits_a_audio(b: np.ndarray, bits: int = BITS_MUESTRA, tipo: Cuantizador | str = CUANTIZADOR,
                 mu: float = MU, secuencia: Secuencia = SECUENCIA) -> np.ndarray:
    """Desaleatoriza, agrupa en índices y reconstruye las muestras."""
    return reconstruir(bits_a_indices(aleatorizar(b, secuencia), bits), bits, tipo, mu)


def texto_a_bits(datos_texto: bytes, secuencia: Secuencia = SECUENCIA) -> np.ndarray:
    b = np.unpackbits(np.frombuffer(bytes(datos_texto), dtype=np.uint8), bitorder="big")
    return aleatorizar(b, secuencia)


def bits_a_texto(b: np.ndarray, secuencia: Secuencia = SECUENCIA) -> bytes:
    claro = aleatorizar(b, secuencia)
    if claro.size % 8:
        raise ValueError("la cantidad de bits debe ser múltiplo de 8")
    return np.packbits(claro, bitorder="big").tobytes()


def audio_del_rover(segundos: float | None = None) -> np.ndarray:
    """Muestras del audio de ``datos/`` a 16 kHz (los primeros ``segundos``, si se indica)."""
    x = remuestrear(leer_wav(datos.AUDIO), FS_AUDIO).muestras
    return x if segundos is None else x[: int(segundos * FS_AUDIO)]


def bits_audio(segundos: float | None = None) -> np.ndarray:
    """Bits que el rover entrega al modulador."""
    return audio_a_bits(audio_del_rover(segundos))


def bits_texto() -> np.ndarray:
    """Bits que el orbitador entrega al modulador: el parche de configuración."""
    return texto_a_bits(datos.PARCHE.read_bytes())
