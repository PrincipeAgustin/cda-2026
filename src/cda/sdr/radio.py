"""Hardware, ganancias y presupuesto de enlace.

La Eb/N0 no es un parámetro: resulta de la potencia de TX, la pérdida del canal, la
figura de ruido y el ajuste de ganancias. Este módulo la calcula (``presupuesto``) y
elige las ganancias para cumplir el requisito de los labs, Eb/N0 ≥ 10 dB, sin saturar
el ADC (``elegir_ganancias``). El emulador (``plutoemu``) usa exactamente el mismo modelo,
así que lo predicho y lo medido en emulación tienen que coincidir.

Modelo (potencias en dBm, ruido en el ancho de banda de muestreo fs):

  TX   P_tx = P_FS + G_tx + backoff + 10·log(potencia media / pico² por componente)
       P_FS: potencia de un tono complejo a fondo de escala de tx() con atenuación 0 dB.
       EVM de TX (piso del transmisor, AD9363: −34 dB) como ruido en banda.
  canal  P_rx = P_tx − pérdida (por aire a distancia d: espacio libre + desadaptación)
  RX   ruido térmico  N_th = −174 dBm/Hz + NF + 10·log(fs)
       ADC: un tono de potencia P_FS_RX(G) = P_FS_RX0 − G llena el ADC (±2^11);
       ruido de cuantización N_q = P_FS_RX(G) − SNR_q, SNR_q = 10·log(2^22·6) ≈ 74 dB.
  Eb/N0 = P_rx − 10·log(N0_th + N0_q) − 10·log(Rb), combinada con el piso de EVM.

Las constantes del equipo están en ``plutoemu.Hardware``; las marcadas [estimado] se calibran
en la puesta en marcha con ``puesta_en_marcha.medir_ebn0``: por aire se calibra directamente la
combinación (P_FS_TX − pérdida).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace

import numpy as np
from plutoemu import Hardware, perdida_espacio_libre
from plutoemu.hardware import K_DBM_HZ

from .modem import modem, muestra_activa, tasa_simbolos
from .parametros import EBN0_MIN_DB

__all__ = ["ConfigRadio", "Hardware", "K_DBM_HZ", "elegir_ganancias", "factores_forma",
           "perdida_espacio_libre", "perdida_para_ebn0", "presupuesto"]


@dataclass(frozen=True)
class ConfigRadio:
    """Ajustes del operador. Nada se normaliza a 1: la amplitud la fija backoff_tx_db."""

    ganancia_tx_db: float = -10.0    # tx_hardwaregain_chan0 (0 = máximo)
    ganancia_rx_db: float = 30.0     # rx_hardwaregain_chan0 (modo manual)
    backoff_tx_db: float = 0.0       # pico por componente relativo al fondo de escala de tx()
    agc: str = "manual"              # gain_control_mode_chan0

    def amplitud_tx(self, hw: Hardware) -> float:
        """Cuentas de tx() que corresponden al pico ±1 de la forma de onda de la trama."""
        if self.backoff_tx_db > 0:
            raise ValueError("backoff_tx_db > 0 dB satura el DAC")
        return hw.fondo_escala_tx * 10 ** (self.backoff_tx_db / 20)

    def con(self, **cambios) -> "ConfigRadio":
        return replace(self, **cambios)


def _db_suma(*niveles_db: float) -> float:
    return 10 * math.log10(sum(10 ** (x / 10) for x in niveles_db))


def factores_forma(p) -> dict:
    """Potencia media y pico de la trama (pico por componente = 1)."""
    trama, _ = modem(p)
    rng = np.random.default_rng(0)
    x = trama.construir(rng.integers(0, 2, p.bits_payload).astype(np.uint8))
    act = muestra_activa(p, x)
    return dict(potencia_activa=float(np.mean(np.abs(act) ** 2)),
                potencia_media=float(np.mean(np.abs(x) ** 2)),
                pico_complejo=float(np.max(np.abs(x)) ** 2))


def presupuesto(p, perdida_db: float, radio: ConfigRadio | None = None,
                hw: Hardware | None = None, ebn0_min_db: float = EBN0_MIN_DB) -> dict:
    radio, hw = radio or ConfigRadio(), hw or Hardware()
    ff = factores_forma(p)
    base = hw.p_fs_tx_dbm + radio.ganancia_tx_db + radio.backoff_tx_db      # tono-equivalente del pico
    p_tx = base + 10 * math.log10(ff["potencia_activa"])
    p_rx = p_tx - perdida_db
    n_th = K_DBM_HZ + 10 * math.log10(hw.temperatura_k) + hw.nf_db + 10 * math.log10(p.fs)
    p_fs_rx = hw.p_fs_rx0_dbm - radio.ganancia_rx_db
    n_q = p_fs_rx - hw.snr_cuantizacion_db
    n_tot = _db_suma(n_th, n_q)
    n0 = n_tot - 10 * math.log10(p.fs)
    ebn0_ruido = p_rx - n0 - 10 * math.log10(p.rb)
    # Piso de EVM del TX: Es/N0 = −EVM tras el filtro adaptado (sin piso si evm_tx_db es None).
    bits_por_simbolo = p.rb / tasa_simbolos(p)
    if hw.evm_tx_db is None:
        ebn0_evm = math.inf
        ebn0 = ebn0_ruido
    else:
        ebn0_evm = -hw.evm_tx_db - 10 * math.log10(bits_por_simbolo)
        ebn0 = -10 * math.log10(10 ** (-ebn0_ruido / 10) + 10 ** (-ebn0_evm / 10))
    pico_adc = base - perdida_db - p_fs_rx                                    # dBFS por componente
    ruido_adc = n_tot - p_fs_rx
    return dict(
        p_tx_dbm=p_tx, perdida_db=perdida_db, p_rx_dbm=p_rx, n_termico_dbm=n_th,
        n_cuantizacion_dbm=n_q, n0_dbm_hz=n0, ebn0_ruido_db=ebn0_ruido, ebn0_piso_evm_db=ebn0_evm,
        ebn0_db=ebn0, ebn0_min_db=ebn0_min_db, margen_db=ebn0 - ebn0_min_db,
        cumple=ebn0 >= ebn0_min_db, pico_adc_dbfs=pico_adc, ruido_adc_dbfs=ruido_adc,
        satura_adc=pico_adc > -1.0, nivel_adc_ok=-12.0 <= pico_adc <= -6.0,
        perdida_maxima_db=perdida_db + (ebn0_ruido - ebn0_min_db) if ebn0_evm > ebn0_min_db else None,
        ganancia_tx_db=radio.ganancia_tx_db, ganancia_rx_db=radio.ganancia_rx_db,
        backoff_tx_db=radio.backoff_tx_db, rb=p.rb, fs=p.fs)


def elegir_ganancias(p, perdida_db: float, radio: ConfigRadio | None = None,
                     hw: Hardware | None = None, ebn0_min_db: float = EBN0_MIN_DB,
                     margen_db: float = 3.0, pico_objetivo_dbfs: float = -9.0):
    """Ganancias para pico del ADC en ~−9 dBFS (25–50 % de escala) y Eb/N0 ≥ mínimo + margen.

    Parte de la ganancia de TX y el backoff pedidos. Ajusta la ganancia RX para el nivel
    objetivo; si ni con la mínima se evita la saturación, baja la de TX. Si la Eb/N0 no
    alcanza, sube la de TX hasta el máximo. Devuelve (ConfigRadio, presupuesto, avisos).
    """
    radio, hw = radio or ConfigRadio(), hw or Hardware()
    gtx_min, gtx_max = hw.rango_ganancia_tx
    grx_min, grx_max = hw.rango_ganancia_rx
    avisos: list[str] = []

    def ajustar_rx(gtx: float) -> tuple[float, float]:
        base = hw.p_fs_tx_dbm + gtx + radio.backoff_tx_db - perdida_db
        grx = pico_objetivo_dbfs - base + hw.p_fs_rx0_dbm
        return float(np.clip(grx, grx_min, grx_max)), grx

    gtx = float(np.clip(radio.ganancia_tx_db, gtx_min, gtx_max))
    grx, ideal = ajustar_rx(gtx)
    if ideal < grx_min:                      # señal demasiado fuerte: bajar TX
        gtx = float(np.clip(gtx - (grx_min - ideal), gtx_min, gtx_max))
        grx, _ = ajustar_rx(gtx)
        avisos.append(f"señal fuerte: ganancia TX bajada a {gtx:.2f} dB para no saturar el ADC")
    pres = presupuesto(p, perdida_db, radio.con(ganancia_tx_db=gtx, ganancia_rx_db=grx), hw, ebn0_min_db)
    if pres["ebn0_db"] < ebn0_min_db + margen_db and gtx < gtx_max:
        gtx = gtx_max
        grx, _ = ajustar_rx(gtx)
        pres = presupuesto(p, perdida_db, radio.con(ganancia_tx_db=gtx, ganancia_rx_db=grx), hw, ebn0_min_db)
        avisos.append("Eb/N0 insuficiente: ganancia TX llevada al máximo (0 dB)")
    if pres["ebn0_db"] < ebn0_min_db + margen_db:
        avisos.append(f"no se alcanza Eb/N0 ≥ {ebn0_min_db + margen_db:.1f} dB: "
                      f"{pres['ebn0_db']:.1f} dB; reducir la pérdida (acercar las antenas) en "
                      f"{ebn0_min_db + margen_db - pres['ebn0_db']:.1f} dB")
    if pres["satura_adc"]:
        avisos.append(f"ADC saturado: pico {pres['pico_adc_dbfs']:.1f} dBFS")
    return radio.con(ganancia_tx_db=gtx, ganancia_rx_db=grx), pres, avisos


def perdida_para_ebn0(p, ebn0_db: float, radio: ConfigRadio | None = None,
                      hw: Hardware | None = None) -> float:
    """Pérdida de canal [dB] con la que el presupuesto da esa Eb/N0 (bisección).

    Es la pérdida a lograr (alejando o acercando las antenas, o bajando la ganancia de
    TX) para ensayar el enlace a una Eb/N0 dada: la Eb/N0 se ajusta con el hardware, no se
    elige en el simulador.
    """
    lo, hi = 0.0, 250.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if presupuesto(p, mid, radio, hw)["ebn0_db"] > ebn0_db:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2
