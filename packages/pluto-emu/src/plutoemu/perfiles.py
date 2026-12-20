"""Canales calibrados con capturas de un equipo real.

``canal_pluto_plus_915`` reproduce un Pluto+ medido el 14/12/2026 a 915 MHz, TX y RX en el
mismo equipo (1R1T, un solo oscilador para ambos LOs), antenas a 15 cm y RX manual en 60 dB.
Los números se ajustaron sobre capturas de dos módems: QPSK a 8,192 MS/s y Manchester con
portadora residual a 2,56 MS/s. Valen para ese equipo y ese montaje; para otro, son un punto
de partida razonable, no una medición.

Frente a ``Canal()`` cambia tres cosas:

- El piso de EVM de ``Hardware.evm_tx_db`` se desactiva y el ruido del TX lo pone
  ``ruido_tx_rel_db``. El piso de EVM ata ese ruido a una Eb/N0 máxima fija; en el equipo
  medido el piso de QPSK lo explica la respuesta en banda (``multipath``), no ruido aditivo.
- Oscilador compartido: el CFO es el residual medido (décimas de Hz) y no ±0,5 ppm por lado,
  que a 915 MHz darían ≈ 915 Hz. La SRO queda en ~1e-10.
- ``p_fs_rx0_dbm`` efectivo: con la NF de la hoja de datos reproduce el ruido medido con el TX
  apagado. El ruido del RX no necesita un parámetro propio.
"""

from __future__ import annotations

import math
from typing import Literal

import numpy as np

from .canal import Canal
from .hardware import Hardware

# Una entrada por módem porque fs cambia y con ella el piso de ruido del RX.
CALIBRACION = {
    "qpsk": dict(
        # ruido con TX apagado: −40,34 dBFS con RX en 60 dB y fs = 8,192 MS/s, NF 3 dB
        p_fs_rx0_dbm=-1.50,
        # ajuste de la potencia recibida en un barrido de atenuación TX de −30 a −15 dB (±0,6 dB)
        perdida_db=65.17,
        # COTA SUPERIOR: exceso de PSD entre 3,0 y 3,7 MHz (fuera de la banda QPSK) con TX en −10 dB
        ruido_tx_rel_db=-37.0,
        # CFO residual de un tono de 250 kHz; el receptor QPSK estimó 0,9 ± 0,6 Hz
        cfo_hz=0.11,
        # respuesta en banda del equipo, FIR de 5 taps: inclinación de ≈ 2,5 dB en la banda,
        # EVM predicho −22,7 dB; es lo que fija el piso de Eb/N0 por EVM de QPSK
        multipath=(complex(0.001, -0.056), complex(-0.001, -0.031), complex(1.0, -0.001),
                   complex(0.0, 0.029), complex(0.001, 0.059)),
    ),
    "manchester": dict(
        # ruido con TX apagado: −42,20 dBFS con RX en 60 dB y fs = 2,56 MS/s
        p_fs_rx0_dbm=-4.70,
        # barrido de atenuación TX de −35 a −15 dB (±0,4 dB)
        perdida_db=64.28,
        # AJUSTADO, no medido: el valor con el que el emulador da el piso de Eb/N0 por EVM del
        # equipo (≈ 35 dB); el exceso blanco fuera de banda no se detecta en Manchester
        ruido_tx_rel_db=-17.1,
        # mediana del CFO residual estimado por el receptor Manchester
        cfo_hz=0.17,
        # la respuesta en banda (±56 kHz) no explica el piso con una FIR corta
        multipath=None,
    ),
}
IQ_GANANCIA_DB = -0.042    # desbalance IQ del tono de 250 kHz: imagen en −250 kHz a −32,5 dB
IQ_FASE_DEG = 2.70
ANCHO_LINEA_HZ = 0.087     # ancho de línea del tono → ruido de fase de Wiener 2π·Δν/fs rad² por muestra
# El DC no se distingue del ruido (0,07 cuentas) y queda en 0.


def canal_pluto_plus_915(modem: Literal["qpsk", "manchester"], fs: float, fc: float = 915e6, *,
                         seed=None, **cambios) -> Canal:
    """``Canal`` con los valores medidos del Pluto+ a 915 MHz.

    modem: elige la calibración ("qpsk" o "manchester"); cada una se midió con su fs.
    fs: frecuencia de muestreo del RX [Hz]; fija el ruido de fase por muestra.
    fc: portadora [Hz]; convierte el CFO medido en ppm.
    cambios: pisa cualquier argumento de ``Canal`` (``perdida_db``, ``hardware``, ``multipath``…)
        y además ``cfo_hz``, el CFO residual [Hz]. Un ``hardware`` dado se usa tal cual.
    """
    if modem not in CALIBRACION:
        raise ValueError(f"modem debe ser 'qpsk' o 'manchester', no {modem!r}")
    if "cfo_hz" in cambios and ("ppm_tx" in cambios or "ppm_rx" in cambios):
        raise TypeError("pasar cfo_hz o ppm_tx/ppm_rx, no ambos")
    c = CALIBRACION[modem]
    cfo = cambios.pop("cfo_hz", c["cfo_hz"])
    mp = c["multipath"]
    kw = dict(
        perdida_db=c["perdida_db"],
        # Oscilador compartido: todo el CFO residual se carga al lado TX
        ppm_tx=cfo / fc * 1e6, ppm_rx=0.0,
        hardware=Hardware(p_fs_rx0_dbm=c["p_fs_rx0_dbm"], evm_tx_db=None),
        multipath=None if mp is None else np.array(mp),
        iq_ganancia_db=IQ_GANANCIA_DB, iq_fase_deg=IQ_FASE_DEG,
        ruido_fase_rad2=2 * math.pi * ANCHO_LINEA_HZ / fs,
        ruido_tx_rel_db=c["ruido_tx_rel_db"],
    )
    kw.update(cambios)
    return Canal(seed=seed, **kw)
