"""Lab 2: modulación. Bits → símbolos → forma de onda IQ, y el canal selectivo conocido.

Retorno (audio): QPSK Gray a 2,048 Mbit/s con RRC (α = 0,35, span 6, 8 muestras por símbolo).
Forward (texto): Manchester con portadora residual (β = 60°) a 32 kbit/s.
"""

from .canal import P_CANAL, aplicar_canal, canal_discreto, canal_respuesta
from .espectro import b99, papr_db, psd
from .manchester import BETA_NOMINAL, L_FORWARD, RB_FORWARD, filtro_bordes, transmitir
from .mapeo import codificar_manchester, codificar_nrz, mapear_bpsk, mapear_qpsk, tabla_qpsk
from .pulsos import (conformar, disenar_rrc, espectro_rc, isi_residual, normalizar_potencia, pulso_rc,
                     pulso_rrc, upfirdn)

__all__ = [
    "BETA_NOMINAL", "L_FORWARD", "P_CANAL", "RB_FORWARD", "aplicar_canal", "b99", "canal_discreto",
    "canal_respuesta", "codificar_manchester", "codificar_nrz", "conformar", "disenar_rrc", "espectro_rc",
    "filtro_bordes", "isi_residual", "mapear_bpsk", "mapear_qpsk", "normalizar_potencia", "papr_db", "psd",
    "pulso_rc", "pulso_rrc", "tabla_qpsk", "transmitir", "upfirdn",
]
