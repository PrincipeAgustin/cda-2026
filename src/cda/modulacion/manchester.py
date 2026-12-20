"""Transmisor del enlace forward: texto Manchester con portadora residual.

    x[n] = sum_m c_m (L h)[n - mL]          (c_m: mitades Manchester, sum(h) = 1)
    w[n] = (1 * h)[n]                       (portadora: constante con bordes suaves)
    s[n] = g (cos(beta) w[n] + j sin(beta) x[n])

``g`` normaliza la potencia total (portadora + datos) a 1 en el núcleo
``[len(h)-1, 2 L N)``. ``h`` es un RRC de suma unitaria (``filtro_bordes``).
"""

from __future__ import annotations

import math

import numpy as np

from .pulsos import disenar_rrc

L_FORWARD = 8            # muestras por mitad Manchester (Lab 2)
RB_FORWARD = 32_000      # bit/s (MRN Handbook R4, tabla 3-20)
BETA_NOMINAL = 60.0      # grados (CCSDS 211.1-B-4, 3.3.5)


def filtro_bordes(alpha=0.35, span=6, L=L_FORWARD):
    """RRC de suma unitaria: suaviza los bordes de la portadora y conforma cada mitad Manchester."""
    _, h = disenar_rrc(alpha, span, L)
    return h / np.sum(h)


def transmitir(bits, h, beta_deg=BETA_NOMINAL, L=L_FORWARD):
    """Regenera la IQ del texto con el modelo del Lab 2.

    Devuelve dict con iq, g, w, x, a, mitades, pulso_bit, nucleo, beta, ``L`` y
    ``muestras_bit`` (= 2 L).
    """
    bits = np.asarray(bits)
    h = np.asarray(h)
    a = 2 * bits.astype(np.int8) - 1                     # bit 1 -> +1 (mitades +1, -1)
    mitades = np.stack([a, -a], axis=1).reshape(-1)
    pulso = L * h
    u = np.zeros((len(mitades) - 1) * L + 1)
    u[::L] = mitades
    x = np.convolve(u, pulso)
    n_entrada = len(mitades) * L
    w = np.convolve(np.ones(n_entrada), h)
    x = np.pad(x, (0, len(w) - len(x)))
    ini, fin = len(h) - 1, n_entrada
    if fin <= ini:
        raise ValueError(f"hacen falta más de {ini // (2 * L)} bits para normalizar la potencia en el núcleo")
    beta = math.radians(beta_deg)
    iq = math.cos(beta) * w + 1j * math.sin(beta) * x
    g = 1 / math.sqrt(np.mean(np.abs(iq[ini:fin]) ** 2))
    pulso_bit = np.r_[pulso, np.zeros(L)] - np.r_[np.zeros(L), pulso]
    return dict(iq=g * iq, g=g, w=w, x=x, a=a, mitades=mitades, pulso_bit=pulso_bit,
                nucleo=[ini, fin], beta=beta, L=int(L), muestras_bit=2 * int(L))
