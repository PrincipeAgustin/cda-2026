"""El medio entre el TX y el RX: pérdida, relojes e imperfecciones."""

from __future__ import annotations

from typing import TYPE_CHECKING

import numpy as np

from .hardware import Hardware

if TYPE_CHECKING:
    from .pluto import Pluto


class Canal:
    """Lo que hay entre el DAC de un Pluto y el ADC de otro (o del mismo).

    Un ``Canal`` guarda el último buffer que se transmitió y quién lo transmitió; cualquier
    ``Pluto`` conectado a él lo recibe. También guarda el generador aleatorio, para que una
    semilla fije todo el ruido de una corrida.

    perdida_db: pérdida de potencia entre la salida del TX y la entrada del RX (por aire:
        ``perdida_espacio_libre`` más la desadaptación de las antenas).
    ppm_tx, ppm_rx: error de cada oscilador. De ellos salen el CFO y la SRO.
    hardware: constantes del equipo; por defecto las de ``Hardware()``.
    dc: componente continua a la salida del ADC, como fracción del fondo de escala.
    iq_ganancia_db, iq_fase_deg: desbalance entre las ramas I y Q del RX.
    multipath: respuesta al impulso (FIR complejo, en muestras del RX) del canal.
    ruido_fase_rad2: varianza del incremento de fase por muestra (ruido de fase de Wiener).
    ruido_tx_rel_db: ruido blanco sumado a las cuentas del TX, relativo a su potencia media.
        Modela el ruido del transmisor que sube con su nivel; None lo desactiva.
    ancho_evm_hz: banda en la que se define el piso de EVM del TX (``Hardware.evm_tx_db``).
        Por defecto, el ``tx_rf_bandwidth`` del Pluto que transmite.
    """

    def __init__(self, perdida_db: float = 40.0, ppm_tx: float = +0.5, ppm_rx: float = -0.5,
                 seed=None, *, hardware: Hardware | None = None, dc: complex = 0,
                 iq_ganancia_db: float = 0.0, iq_fase_deg: float = 0.0,
                 multipath=None, ruido_fase_rad2: float = 0.0,
                 ruido_tx_rel_db: float | None = None, ancho_evm_hz: float | None = None):
        self.perdida_db = perdida_db
        self.ppm_tx, self.ppm_rx = ppm_tx, ppm_rx
        self.hardware = hardware or Hardware()
        self.rng = np.random.default_rng(seed)
        self.dc = dc
        self.iq_ganancia_db, self.iq_fase_deg = iq_ganancia_db, iq_fase_deg
        self.multipath = None if multipath is None else np.asarray(multipath, complex)
        self.ruido_fase_rad2 = ruido_fase_rad2
        self.ruido_tx_rel_db = ruido_tx_rel_db
        self.ancho_evm_hz = ancho_evm_hz
        self.tx_cuentas: np.ndarray | None = None   # último buffer de tx(), ya recortado por el DAC
        self.transmisor: Pluto | None = None        # el Pluto que lo transmitió
        self.ganancia_rx_agc: float | None = None   # última ganancia que eligió el AGC [dB], sin recortar

    @property
    def e_tx(self) -> float:
        return self.ppm_tx * 1e-6

    @property
    def e_rx(self) -> float:
        return self.ppm_rx * 1e-6

    @property
    def fc(self) -> float | None:
        """tx_lo del Pluto que transmite (None si nadie transmitió)."""
        return None if self.transmisor is None else self.transmisor.tx_lo

    @property
    def cfo(self) -> float:
        """CFO residual [Hz] con LOs nominales iguales: fc·(ε_tx − ε_rx)."""
        return (self.fc or 0.0) * (self.e_tx - self.e_rx)

    @property
    def sro(self) -> float:
        """Error relativo de la tasa de muestreo del RX frente a la del TX."""
        return (1 + self.e_tx) / (1 + self.e_rx) - 1
