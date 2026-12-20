"""Receptor del enlace forward (Manchester con portadora residual), con sincronismo conocido.

Filtro acoplado al pulso de bit completo p_b = p(t) − p(t − Tb/2), muestreo en D + 2L·k y decisión por el signo de Q.
Eb/N0 es la energía TOTAL por bit (incluye la portadora): Pb = Q(√(2 sin²β · Eb/N0)).
"""

from __future__ import annotations

import math

import numpy as np

from .desempeno import q
from ..modulacion.manchester import BETA_NOMINAL, L_FORWARD


class ReceptorManchester:
    """Filtro acoplado al pulso de bit, muestreo en D + 2L k y decisión por signo en Q.

    ``tx`` es el dict de ``cda.modulacion.manchester.transmitir``.
    """

    def __init__(self, tx):
        self.tx = tx
        self.muestras_bit = int(tx.get('muestras_bit', 2 * tx.get('L', L_FORWARD)))
        self.h = tx['pulso_bit'][::-1].copy()            # real: la conjugación no cambia nada
        self.ep = float(np.sum(tx['pulso_bit'] ** 2))
        self.D = len(tx['pulso_bit']) - 1                # pico de la cascada
        self.escala = tx['g'] * self.ep
        self.n = len(tx['a'])
        # Portadora conocida a la salida del filtro (para restarla en la EVM)
        portadora = np.convolve(tx['g'] * math.cos(tx['beta']) * tx['w'], self.h)
        self.portadora = portadora[self.indices(0)] / self.escala
        self.ref = 1j * math.sin(tx['beta']) * tx['a']   # referencia de datos

    def indices(self, delta):
        return self.D + delta + self.muestras_bit * np.arange(self.n)

    def observar(self, r, delta=0, fase=0.0):
        y = np.convolve(r * np.exp(-1j * fase), self.h)
        return y[self.indices(delta)] / self.escala

    def decidir(self, z):
        return (z.imag > 0).astype(np.uint8)

    def evm(self, z):
        e = z - self.portadora - self.ref
        return float(math.sqrt(np.sum(np.abs(e) ** 2) / np.sum(np.abs(self.ref) ** 2)))


def estimar_fase(r, nucleo):
    """theta = arg(media de r en el núcleo). Manchester tiene media nula: queda la portadora."""
    ini, fin = nucleo
    return float(np.angle(np.mean(r[ini:fin])))


def pb_teorica(ebn0_db, beta_deg=BETA_NOMINAL):
    """Pb = Q(sqrt(2 sin^2(beta) Eb/N0)), Eb/N0 total en dB."""
    return q(math.sqrt(2 * math.sin(math.radians(beta_deg)) ** 2 * 10 ** (ebn0_db / 10)))
