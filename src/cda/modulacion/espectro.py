"""Medidas espectrales y de envolvente.
"""

from __future__ import annotations

import numpy as np
from scipy.signal import welch


def psd(x, fs, seg_s=None, nperseg=4096):
    """PSD bilateral por Welch (Hann, sin detrend), centrada con fftshift. Devuelve (f, p)."""
    if seg_s is not None:
        nperseg = int(round(seg_s * fs))
    nperseg = min(nperseg, len(x))
    f, p = welch(x, fs=fs, window="hann", nperseg=nperseg, return_onesided=False,
                 detrend=False, scaling="density")
    return np.fft.fftshift(f), np.fft.fftshift(p)


def b99(f, p, frac=0.99):
    """Menor ancho simétrico alrededor de 0 que contiene la fracción pedida de la potencia."""
    orden = np.argsort(np.abs(f))
    acum = np.cumsum(p[orden]) / p.sum()
    return 2 * np.abs(f[orden][np.searchsorted(acum, frac)])


def papr_db(x):
    """Relación potencia pico a potencia media [dB]."""
    return 10 * np.log10(np.max(np.abs(x) ** 2) / np.mean(np.abs(x) ** 2))
