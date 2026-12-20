"""Constantes del equipo (Pluto+ / AD9363) y pérdida por aire."""

from __future__ import annotations

import math
import warnings
from dataclasses import dataclass

K_DBM_HZ = 10 * math.log10(1.380649e-23 * 1000)   # k en dBm/Hz por kelvin: kT = K_DBM_HZ + 10·log(T)
C = 299_792_458.0                                 # m/s


@dataclass(frozen=True)
class Hardware:
    """Constantes del Pluto+ / AD9363 que fijan la escala física del emulador.

    Las marcadas [estimado] no salen de la hoja de datos: conviene medirlas con el equipo
    propio. La pérdida del canal y ``p_fs_tx_dbm`` aparecen siempre juntas (P_FS_TX − L),
    así que una medición por aire calibra la combinación.
    """

    p_fs_tx_dbm: float = 7.0                   # [estimado] tono complejo a fondo de escala, atenuación TX 0 dB
    nf_db: float = 3.0                         # figura de ruido del RX (AD9363, hoja de datos a 2,4 GHz)
    p_fs_rx0_dbm: float = -5.0                 # [estimado] entrada que llena el ADC con ganancia RX 0 dB
    evm_tx_db: float | None = -34.0            # EVM del transmisor (AD9363, hoja de datos); None lo desactiva
    fondo_escala_tx: float = 2.0**14           # cuentas de tx() a fondo de escala (convención de pyadi-iio)
    fondo_escala_rx: float = 2.0**11           # ADC de 12 bits
    rango_ganancia_tx: tuple = (-89.75, 0.0)   # tx_hardwaregain_chan0 [dB] (atenuación)
    rango_ganancia_rx: tuple = (-3.0, 71.0)    # [estimado] rx_hardwaregain_chan0 manual [dB]
    temperatura_k: float = 290.0

    @property
    def snr_cuantizacion_db(self) -> float:
        """Tono a fondo de escala frente al ruido de redondeo (1/12 cuenta² por componente)."""
        return 10 * math.log10(self.fondo_escala_rx**2 / (2 / 12))


def perdida_espacio_libre(distancia_m: float, fc: float, ganancia_tx_dbi: float = 0.0,
                          ganancia_rx_dbi: float = 0.0, perdida_desadaptacion_db: float = 0.0) -> float:
    """Pérdida total por aire L(d) [dB] = 20·log10(4π·d/λ) − G_tx − G_rx + L_des, con λ = c/fc.

    Solo vale en campo lejano: con d < λ avisa, porque ahí la pérdida hay que medirla.
    ``perdida_desadaptacion_db`` cubre antenas que no son de la banda (desconocida: medir).
    """
    if distancia_m <= 0:
        raise ValueError("distancia_m debe ser > 0")
    lam = C / fc
    if distancia_m < lam:
        warnings.warn(f"d = {distancia_m:g} m < λ = {lam:.3f} m: campo cercano, la fórmula de "
                      "espacio libre no es válida; medir la pérdida", UserWarning, stacklevel=2)
    l_el = 20 * math.log10(4 * math.pi * distancia_m / lam)
    return l_el - ganancia_tx_dbi - ganancia_rx_dbi + perdida_desadaptacion_db
