"""Pulsos de Nyquist (RC/RRC), diseño del FIR, conformación e ISI residual.

Las variables ``u = t/Ts`` y ``nu = f/Rs`` están normalizadas al período de símbolo.
"""

from __future__ import annotations

import numpy as np


def pulso_rc(u, alpha):
    """Coseno alzado en u = t/Ts, con p(0) = 1."""
    u = np.asarray(u, dtype=float)
    if alpha == 0:
        return np.sinc(u)
    den = 1 - (2 * alpha * u) ** 2
    sing = np.isclose(np.abs(u), 1 / (2 * alpha), atol=1e-12)
    out = np.empty_like(u)
    out[~sing] = np.sinc(u[~sing]) * np.cos(np.pi * alpha * u[~sing]) / den[~sing]
    out[sing] = (np.pi / 4) * np.sinc(1 / (2 * alpha))
    return out


def espectro_rc(nu, alpha):
    """Respuesta ideal del RC con H(0) = 1, en nu = f/Rs.

    Con alpha = 0 devuelve el rectángulo |nu| <= 1/2.
    """
    f = np.abs(np.asarray(nu, dtype=float))
    out = np.zeros_like(f)
    out[f <= (1 - alpha) / 2] = 1.0
    if alpha == 0:
        return out
    tr = (f > (1 - alpha) / 2) & (f < (1 + alpha) / 2)
    out[tr] = 0.5 * (1 + np.cos(np.pi / alpha * (f[tr] - (1 - alpha) / 2)))
    return out


def pulso_rrc(u, alpha):
    """Raíz de coseno alzado en u = t/Ts, con los límites singulares explícitos."""
    u = np.asarray(u, dtype=float)
    if alpha == 0:
        return np.sinc(u)
    cero = np.isclose(u, 0, atol=1e-12)
    sing = np.isclose(np.abs(u), 1 / (4 * alpha), atol=1e-12)
    n = ~(cero | sing)
    v = u[n]
    out = np.empty_like(u)
    out[n] = (np.sin(np.pi * v * (1 - alpha)) + 4 * alpha * v * np.cos(np.pi * v * (1 + alpha))) \
             / (np.pi * v * (1 - (4 * alpha * v) ** 2))
    out[cero] = 1 + alpha * (4 / np.pi - 1)
    out[sing] = alpha / np.sqrt(2) * ((1 + 2 / np.pi) * np.sin(np.pi / (4 * alpha))
                                      + (1 - 2 / np.pi) * np.cos(np.pi / (4 * alpha)))
    return out


def disenar_rrc(alpha, span, L):
    """FIR RRC de span*L + 1 coeficientes y energía unitaria. Devuelve (t/Ts, h)."""
    mitad = span * L // 2
    t = np.arange(-mitad, mitad + 1) / L
    h = pulso_rrc(t, alpha)
    return t, h / np.sqrt(np.sum(h ** 2))


def upfirdn(h, x, up):
    """Inserta up-1 ceros y filtra, conservando la cola completa del FIR.

    Salida de largo ``(len(x)-1)*up + len(h)``. No es ``scipy.signal.upfirdn``
    (aquella agrega ``up-1`` ceros finales al tren de impulsos).
    """
    u = np.zeros((len(x) - 1) * up + 1, dtype=np.result_type(x, h))
    u[::up] = x
    return np.convolve(u, h)


def conformar(simbolos, h, sps):
    """Señal conformada: sobremuestreo por ``sps`` + convolución completa con ``h``.

    El símbolo m queda centrado en el índice ``m*sps + (len(h)-1)//2``.
    """
    return upfirdn(h, np.asarray(simbolos), sps)


def isi_residual(g, L):
    """Máximo y suma del aporte de los vecinos (en %) al muestrear g cada L desde su pico."""
    k = int(np.argmax(np.abs(g)))
    taps = g[k % L::L]
    vecinos = np.delete(taps, k // L)
    return 100 * np.max(np.abs(vecinos)) / abs(g[k]), 100 * np.sum(np.abs(vecinos)) / abs(g[k])


def normalizar_potencia(iq, ini, fin):
    """Escala ``iq`` para potencia media 1 en ``iq[ini:fin]``. Devuelve (iq_norm, g)."""
    g = 1 / np.sqrt(np.mean(np.abs(iq[ini:fin]) ** 2))
    return iq * g, g
