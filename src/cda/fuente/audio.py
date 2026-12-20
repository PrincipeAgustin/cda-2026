"""Lectura y remuestreo de audio PCM16.

Las muestras se escalan por 2^15 fijo, no por el pico observado: la amplitud relativa entre archivos se conserva.
"""

from __future__ import annotations

from dataclasses import dataclass
from math import gcd
from pathlib import Path
import wave

import numpy as np
from scipy.signal import resample_poly

ESCALA_PCM16 = 32768.0


@dataclass(frozen=True)
class SenalAudio:
    muestras: np.ndarray        # en [-1, 1)
    fs_hz: int
    fs_original_hz: int

    @property
    def duracion_s(self) -> float:
        return self.muestras.size / self.fs_hz


def leer_wav(ruta: str | Path) -> SenalAudio:
    """Lee un WAV PCM lineal de 16 bits y un canal."""
    with wave.open(str(ruta), "rb") as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getcomptype()) != (1, 2, "NONE"):
            raise ValueError("se requiere un WAV PCM lineal, mono y de 16 bits")
        fs = wav.getframerate()
        crudo = wav.readframes(wav.getnframes())
    muestras = np.frombuffer(crudo, dtype="<i2").astype(np.float64) / ESCALA_PCM16
    return SenalAudio(muestras, fs, fs)


def escribir_wav(ruta: str | Path, muestras: np.ndarray, fs_hz: int) -> None:
    """Guarda muestras en [-1, 1) como WAV PCM16 mono."""
    pcm = np.clip(np.round(np.asarray(muestras) * ESCALA_PCM16), -32768, 32767).astype("<i2")
    with wave.open(str(ruta), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(int(fs_hz))
        wav.writeframes(pcm.tobytes())


def remuestrear(senal: SenalAudio, fs_hz: int) -> SenalAudio:
    """Cambia la frecuencia de muestreo con el FIR polifásico antialias de SciPy (Kaiser, β = 5)."""
    if fs_hz <= 0:
        raise ValueError("la frecuencia de muestreo debe ser positiva")
    if fs_hz == senal.fs_hz:
        return senal
    d = gcd(senal.fs_hz, fs_hz)
    y = resample_poly(senal.muestras, up=fs_hz // d, down=senal.fs_hz // d, window=("kaiser", 5.0))
    # El filtro puede pasarse levemente del rango PCM en los bordes.
    y = np.clip(y, -1.0, np.nextafter(1.0, 0.0))
    return SenalAudio(y, fs_hz, senal.fs_original_hz)
