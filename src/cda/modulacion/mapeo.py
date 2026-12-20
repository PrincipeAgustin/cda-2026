"""Mapeo de bits a símbolos y códigos de línea.

Convención QPSK de los labs: Gray, el **segundo** bit de cada par
decide el signo de I y el **primero** el de Q; bit 0 -> +1/sqrt(2), bit 1 -> -1/sqrt(2).
Energía media por símbolo Es = 1.
"""

from __future__ import annotations

import numpy as np


def mapear_bpsk(bits):
    """BPSK antipodal: bit 0 -> +1, bit 1 -> -1 (complejo, Q = 0)."""
    return (1 - 2 * np.asarray(bits, dtype=np.int8)).astype(np.complex128)


def mapear_qpsk(bits):
    """QPSK Gray de los labs; ``len(bits)`` debe ser par."""
    b = np.asarray(bits, dtype=np.int8).reshape(-1, 2)
    i = (1 - 2 * b[:, 1]) / np.sqrt(2)   # el segundo bit decide el signo de I
    q = (1 - 2 * b[:, 0]) / np.sqrt(2)   # el primer bit decide el signo de Q
    return i + 1j * q


def tabla_qpsk():
    """(constelación, etiquetas) de la QPSK de los labs.

    El punto ``c[k]`` lleva la etiqueta ``etiquetas[k]`` y ``mapear_qpsk(etiquetas[k]) == c[k]``.
    """
    return (np.array([1 + 1j, -1 + 1j, -1 - 1j, 1 - 1j]) / np.sqrt(2),
            np.array([[0, 0], [0, 1], [1, 1], [1, 0]], dtype=np.uint8))


def codificar_manchester(bits):
    """Manchester (bit 1 -> +1, -1; bit 0 -> -1, +1): dos mitades por bit, int8."""
    primera = 2 * np.asarray(bits, dtype=np.int8) - 1
    return np.column_stack([primera, -primera]).ravel()


def codificar_nrz(bits):
    """NRZ bipolar: bit 1 -> +1, bit 0 -> -1, int8."""
    return 2 * np.asarray(bits, dtype=np.int8) - 1
