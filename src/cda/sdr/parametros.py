"""Parámetros del enlace SDR. Todos los números derivados salen de acá.

Regla: se implementa lo decidido en los laboratorios. Un valor solo cambia si el hardware lo
impide, y el cambio se justifica acá. Hay uno solo: el L del enlace forward (ver
``ParametrosManchester``).

Retorno (audio, QPSK), todo de los Labs 2 y 3, factible en el Pluto sin cambios:
    Rb = 2,048 Mbit/s, QPSK Gray, RRC α = 0,35, span 6, L = 8 → Rs = 1,024 Mbaud,
    fs = 8,192 MSps (≥ 2,083 MSps: no necesita FIR de decimación), fc = 401,6 MHz.

Los valores de la referencia de implementación (sps 4, span 11, 1 MSps, 915 MHz) quedan en
``ParametrosQPSK.referencia()`` solo para comparar con su línea de base.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

import numpy as np

# Frecuencia de muestreo del AD9363: el ADC no baja de 25 MHz y sin FIR la decimación máxima es
# 12 → 2,083 MSps; con el FIR (decimación ×4) se llega a 25 MHz/48 = 520,833 kSps.
FS_MIN_SIN_FIR = 25e6 / 12          # 2,0833 MSps
FS_MIN_ABSOLUTA = 25e6 / 48         # 520,833 kSps (con FIR de decimación)
FS_MAX = 61.44e6

# Requisito de diseño de los labs: con Eb/N0 ≥ 10 dB el texto llega sin errores. La Eb/N0 no se
# elige: sale del presupuesto de enlace (``radio.presupuesto``) y se verifica que lo cumpla con margen.
EBN0_MIN_DB = 10.0


@dataclass(frozen=True)
class ParametrosQPSK:
    """Enlace de retorno (rover → orbitador): audio en QPSK con trama STF/LTF/payload/GAP."""

    fs: float = 8_192_000          # Hz = sps·Rb/2 con Rb = 2,048 Mbit/s (Lab 2)
    sps: int = 8                   # muestras por símbolo (Lab 2, L = 8)
    beta: float = 0.35             # roll-off del RRC (Lab 2)
    span: int = 6                  # largo del RRC en símbolos (Lab 2)
    fc: float = 401.6e6            # Hz, portadora de retorno (Lab 2, Proximity-1 UHF)
    stf_periodo_sym: int = 2       # período del STF en símbolos
    stf_reps: int = 16             # repeticiones del STF
    ltf_mitad_sym: int = 32        # símbolos de cada mitad del LTF
    payload_sym: int = 512         # símbolos QPSK de datos por trama
    gap_sym: int = 64              # símbolos de ceros entre tramas
    semilla_preambulo: int = 1234  # semilla de STF/LTF (compartida TX/RX)
    w_det: int = 128               # ventana de Schmidl & Cox [muestras] (con la métrica filtrada)
    min_run: int = 48              # largo mínimo del plateau [muestras]
    umbral: float = 0.5            # umbral de la métrica de detección
    extra: dict = field(default_factory=dict, compare=False)

    def __post_init__(self) -> None:
        if self.sps < 2 or self.span < 2 or not 0 <= self.beta <= 1:
            raise ValueError("sps y span deben ser >= 2 y beta estar en [0, 1]")
        if (self.span * self.sps) % 2:
            raise ValueError("span*sps debe ser par para que el RRC tenga centro entero")
        if self.w_det >= self.stf_sym * self.sps - self.d:
            raise ValueError("la ventana de detección debe ser más corta que el STF menos D")

    @property
    def d(self) -> int:
        """Período del STF en muestras (retardo de Schmidl & Cox)."""
        return self.stf_periodo_sym * self.sps

    @property
    def stf_sym(self) -> int:
        return self.stf_periodo_sym * self.stf_reps

    @property
    def ltf_sym(self) -> int:
        return 2 * self.ltf_mitad_sym

    @property
    def rs(self) -> float:
        """Tasa de símbolos [baud]."""
        return self.fs / self.sps

    @property
    def rb(self) -> float:
        """Tasa binaria bruta [bit/s]."""
        return 2 * self.rs

    @property
    def bits_payload(self) -> int:
        return 2 * self.payload_sym

    @property
    def rango_cfo_grueso(self) -> float:
        """±fs/(2D) [Hz]."""
        return self.fs / (2 * self.d)

    @property
    def rango_cfo_fino(self) -> float:
        """±fs/(2·H·sps) [Hz]."""
        return self.fs / (2 * self.ltf_mitad_sym * self.sps)

    def presupuesto_offsets(self, ppm_tx: float, ppm_rx: float, n_sym: int | None = None) -> dict:
        """CFO, SRO y deriva de timing por trama para los ppm de cada oscilador."""
        e_tx, e_rx = ppm_tx * 1e-6, ppm_rx * 1e-6
        n = n_sym if n_sym is not None else self.stf_sym + self.ltf_sym + self.payload_sym
        cfo = self.fc * (e_tx - e_rx)
        return dict(cfo_hz=cfo, sro=(1 + e_tx) / (1 + e_rx) - 1,
                    sro_muestras_por_s=self.fs * ((1 + e_tx) / (1 + e_rx) - 1),
                    deriva_sym=n * abs(e_tx - e_rx),
                    cfo_en_rango_grueso=abs(cfo) < self.rango_cfo_grueso,
                    cfo_en_rango_fino=abs(cfo) < self.rango_cfo_fino)

    def con(self, **cambios) -> "ParametrosQPSK":
        return replace(self, **cambios)

    @classmethod
    def referencia(cls, **cambios) -> "ParametrosQPSK":
        """Valores de la referencia de implementación (para comparar con su línea de base)."""
        base = dict(fs=1_000_000, sps=4, span=11, fc=915e6, w_det=64, min_run=32)
        base.update(cambios)
        return cls(**base)


def db(x: float) -> float:
    return 10 * math.log10(x)


def _hex_a_bits(hexa: str) -> np.ndarray:
    return np.unpackbits(np.frombuffer(bytes.fromhex(hexa), np.uint8))


@dataclass(frozen=True)
class ParametrosManchester:
    """Enlace forward (orbitador → rover): texto Manchester con portadora residual.

    Mismo modelo de señal que los Labs 2 y 3 (``cda.modulacion.manchester.transmitir``):
        s = g·(cos β + j sin β·x),  x = Σ c_m·(L h)[n − mL],  c_m mitades Manchester.

    Único cambio impuesto por el hardware: L = 40 muestras por mitad → fs = 2·L·Rb = 2,56 MSps.
    El L = 8 del Lab da 512 kSps, debajo del mínimo absoluto del AD9363 (520,833 kSps, aun con
    FIR). Se elige el menor múltiplo de 8 con fs ≥ 2,083 MSps, para no depender del FIR de
    decimación; al ser múltiplo de 8, la grilla del Lab es una submuestra exacta (cada 5
    muestras). La forma de onda en tiempo continuo (Rb, α, span en mitades, β) es la del Lab.

    Agregados que el Lab no tenía porque suponía sincronismo ideal:
    - Receptor de baja FI: rx_lo = fc − f_if, así la portadora residual no cae en DC.
    - Trama estilo CCSDS Proximity-1: secuencia idle + ASM + payload.
    """

    rb: float = 32_000             # bit/s (MRN Handbook R4, tabla 3-20; Lab 3)
    L: int = 40                    # muestras por mitad Manchester (Lab: 8)
    alpha: float = 0.35            # roll-off del RRC de bordes (Lab 2)
    span: int = 6                  # largo del RRC en mitades (Lab 2)
    beta_deg: float = 60.0         # índice de modulación (CCSDS 211.1-B-4, 3.3.5)
    fc: float = 437.1e6            # Hz, portadora forward (Lab 2, Proximity-1 UHF)
    f_if: float = 200e3            # Hz, frecuencia intermedia del receptor
    idle_hex: str = "352EF853352EF853"   # secuencia idle de Proximity-1, dos veces
    asm_hex: str = "FAF320"        # Attached Sync Marker de Proximity-1 (CCSDS 211.0)
    payload_bits: int = 2048       # bits de payload por trama
    ventana_portadora_bits: int = 128    # promedio móvil de la portadora [bits] (32: σθ ≈ 8°; 128: ≈ 4°)
    busqueda_cfo: float = 150e3    # Hz, búsqueda de la línea de portadora (cubre ±25 ppm a 2,44 GHz)
    umbral: float = 0.5            # correlación normalizada con el preámbulo

    def __post_init__(self) -> None:
        if self.L < 2 or self.span < 2 or (self.span * self.L) % 2:
            raise ValueError("L y span deben ser >= 2 y span*L par")
        if not 0 < self.beta_deg < 90:
            raise ValueError("beta debe estar entre 0 y 90 grados (portadora residual)")
        if self.f_if + self.busqueda_cfo + (1 + self.alpha) * self.rb >= self.fs / 2:
            raise ValueError("f_if + búsqueda de CFO + ancho de banda supera fs/2")

    @property
    def fs(self) -> float:
        return 2 * self.L * self.rb

    @property
    def muestras_bit(self) -> int:
        return 2 * self.L

    @property
    def bits_payload(self) -> int:
        return self.payload_bits

    @property
    def bits_preambulo(self) -> np.ndarray:
        """idle + ASM: todo lo conocido que precede al payload."""
        return np.r_[_hex_a_bits(self.idle_hex), _hex_a_bits(self.asm_hex)].astype(np.uint8)

    @property
    def bits_trama(self) -> int:
        return len(self.bits_preambulo) + self.payload_bits

    def presupuesto_offsets(self, ppm_tx: float, ppm_rx: float) -> dict:
        cfo = self.fc * (ppm_tx - ppm_rx) * 1e-6
        return dict(cfo_hz=cfo, cfo_en_rango=abs(cfo) < self.busqueda_cfo,
                    deriva_bits=self.bits_trama * abs(ppm_tx - ppm_rx) * 1e-6)

    def con(self, **cambios) -> "ParametrosManchester":
        return replace(self, **cambios)
