"""Un Pluto emulado con el subconjunto de la API de ``adi.Pluto`` que usa una cadena DSP."""

from __future__ import annotations

import math

import numpy as np

from .canal import Canal
from .hardware import K_DBM_HZ

_PUERTO_RX = ("voltage0", "rf_port_select", False)


class Pluto:
    """Reemplazo de ``adi.Pluto`` conectado a un ``Canal``.

    Cualquier Pluto puede transmitir y recibir: uno solo hace de TX y RX (1R1T), y dos que
    comparten un ``Canal`` hacen un enlace. ``rx()`` lee lo último que se transmitió en el
    canal, con la atenuación y el LO del Pluto que lo transmitió.

    La SNR no es un parámetro: sale de la potencia del TX, la pérdida, la figura de ruido y
    las ganancias, como en el equipo.

    Los valores iniciales imitan un ``adi.Pluto`` recién conectado: muestreo de 2,5 MS/s, LOs
    en 2,4 GHz, anchos de banda de 2 MHz, buffer RX de 1024 muestras, buffer TX no cíclico,
    AGC ``slow_attack`` y atenuación de TX de 10 dB. ``rx_hardwaregain_chan0`` empieza en
    71 dB (lo que reporta el AGC sin señal) y, fuera de modo ``manual``, devuelve la última
    ganancia del AGC.

    puerto_rx_sin_enrutar: reproduce el clon Pluto+ que reporta ``A_BALANCED`` pero no conecta
        la entrada RX hasta que se escribe ``rf_port_select``; mientras tanto ``rx()`` solo
        devuelve ruido.
    """

    def __init__(self, uri: str = "emu:", canal: Canal | None = None, *,
                 puerto_rx_sin_enrutar: bool = False):
        self.uri = uri
        self.canal = canal if canal is not None else Canal()
        self.sample_rate = 2_500_000
        self.rx_lo = self.tx_lo = 2_400_000_000
        self.rx_rf_bandwidth = self.tx_rf_bandwidth = 2_000_000
        self.rx_buffer_size = 1024
        self.tx_cyclic_buffer = False
        self.gain_control_mode_chan0 = "slow_attack"
        self._ganancia_rx_manual = 71.0
        self._ganancia_rx_agc: float | None = None
        self.tx_hardwaregain_chan0 = -10.0
        self.dds_scales = [0.0] * 8              # el emulador no modela el DDS; se guarda lo escrito
        self._rx_enrutado = not puerto_rx_sin_enrutar

    def __repr__(self) -> str:
        return f"Pluto({self.uri!r})"

    @property
    def rx_hardwaregain_chan0(self) -> float:
        if self.gain_control_mode_chan0 != "manual" and self._ganancia_rx_agc is not None:
            return self._ganancia_rx_agc
        return self._ganancia_rx_manual

    @rx_hardwaregain_chan0.setter
    def rx_hardwaregain_chan0(self, valor: float) -> None:
        self._ganancia_rx_manual = valor

    # ------------------------------------------------------------ atributos IIO
    def _set_iio_attr(self, channel_name, attr_name, output, value) -> None:
        if (channel_name, attr_name, output) != _PUERTO_RX:
            raise NotImplementedError("el emulador solo modela rf_port_select del RX")
        if value != "A_BALANCED":
            raise OSError(22, "Invalid argument")   # EINVAL, como el driver
        self._rx_enrutado = True

    def _get_iio_attr_str(self, channel_name, attr_name, output) -> str:
        if (channel_name, attr_name, output) != _PUERTO_RX:
            raise NotImplementedError("el emulador solo modela rf_port_select del RX")
        return "A_BALANCED"

    # ------------------------------------------------------------ TX
    def tx(self, iq) -> None:
        """Carga el buffer del DAC. Lo que pase de ±fondo de escala por componente se recorta."""
        if not self.tx_cyclic_buffer:
            raise NotImplementedError("el emulador solo modela el buffer cíclico de TX "
                                      "(tx_cyclic_buffer = True)")
        fs_dac = self.canal.hardware.fondo_escala_tx
        c = np.asarray(iq, np.complex128)
        c = np.clip(c.real, -fs_dac, fs_dac) + 1j * np.clip(c.imag, -fs_dac, fs_dac)
        self.canal.tx_cuentas, self.canal.transmisor = c, self

    def tx_destroy_buffer(self) -> None:
        """Apaga el TX de este Pluto. No toca lo que transmite otro Pluto del mismo canal."""
        if self.canal.transmisor is self:
            self.canal.tx_cuentas = None

    # ------------------------------------------------------------ RX
    def _ganancia_rx(self, potencia_entrada_mw: float) -> float:
        hw = self.canal.hardware
        if self.gain_control_mode_chan0 == "manual":
            g = float(self._ganancia_rx_manual)
        else:   # AGC simple: lleva el RMS de la entrada a −12 dBFS
            p_dbm = 10 * math.log10(max(potencia_entrada_mw, 1e-30))
            g = -12.0 - p_dbm + hw.p_fs_rx0_dbm
            self.canal.ganancia_rx_agc = g
        g = float(np.clip(g, *hw.rango_ganancia_rx))
        if self.gain_control_mode_chan0 != "manual":
            self._ganancia_rx_agc = g
        return g

    def rx(self) -> np.ndarray:
        """Un buffer de ``rx_buffer_size`` muestras complejas en cuentas del ADC (±2^11)."""
        L, rng, hw = self.canal, self.canal.rng, self.canal.hardware
        n = int(self.rx_buffer_size)
        fs = float(self.sample_rate)
        c, tx = L.tx_cuentas, L.transmisor
        if c is None or tx is None or not self._rx_enrutado:
            sig = np.zeros(n, complex)
        else:
            if L.ruido_tx_rel_db is not None:
                # Ruido del TX proporcional a su potencia media (la del buffer entero)
                sigma = math.sqrt(float(np.mean(np.abs(c) ** 2)) * 10 ** (L.ruido_tx_rel_db / 10) / 2)
                c = c + sigma * (rng.standard_normal(len(c)) + 1j * rng.standard_normal(len(c)))
            gtx = float(np.clip(tx.tx_hardwaregain_chan0, *hw.rango_ganancia_tx))
            # cuentas → √mW: un tono a fondo de escala tiene P_FS_TX + G_tx dBm; luego la pérdida
            a = math.sqrt(10 ** ((hw.p_fs_tx_dbm + gtx - L.perdida_db) / 10)) / hw.fondo_escala_tx
            x = c * a
            # Piso de EVM del TX: ruido que en la banda B tiene −EVM dB de la potencia de la señal
            p_x = float(np.mean(np.abs(x) ** 2))
            if hw.evm_tx_db is not None and p_x > 0:
                b = L.ancho_evm_hz if L.ancho_evm_hz is not None else float(tx.tx_rf_bandwidth)
                var = p_x * 10 ** (hw.evm_tx_db / 10) * fs / b
                x = x + math.sqrt(var / 2) * (rng.standard_normal(len(x)) + 1j * rng.standard_normal(len(x)))
            ratio = (1 + L.e_tx) / (1 + L.e_rx)                              # SRO
            reps = int(np.ceil(n * ratio / len(x))) + 2
            stream = np.tile(x, reps)                                        # buffer cíclico
            if L.multipath is not None:
                stream = np.convolve(stream, L.multipath)[: len(stream)]
            # Cada lectura empieza en un punto al azar del ciclo, con retardo fraccional
            t_idx = rng.uniform(0, len(x)) + np.arange(n) * ratio
            k = np.arange(len(stream))
            sig = np.interp(t_idx, k, stream.real) + 1j * np.interp(t_idx, k, stream.imag)
            # Offset entre LOs: tx_lo·(1+ε_tx) − rx_lo·(1+ε_rx); incluye la FI si rx_lo ≠ tx_lo
            cfo = tx.tx_lo * (1 + L.e_tx) - self.rx_lo * (1 + L.e_rx)
            fase = 2 * np.pi * cfo * np.arange(n) / fs + rng.uniform(0, 2 * np.pi)
            if L.ruido_fase_rad2 > 0:
                fase = fase + np.cumsum(rng.normal(0, np.sqrt(L.ruido_fase_rad2), n))
            sig = sig * np.exp(1j * fase)
        # Ruido térmico referido a la entrada: kT·NF·fs [mW]
        n_mw = 10 ** ((K_DBM_HZ + 10 * math.log10(hw.temperatura_k) + hw.nf_db + 10 * math.log10(fs)) / 10)
        y = sig + math.sqrt(n_mw / 2) * (rng.standard_normal(n) + 1j * rng.standard_normal(n))
        # ADC: un tono de P_FS_RX0 − G dBm llega a ±2^11
        g = self._ganancia_rx(float(np.mean(np.abs(y) ** 2)))
        y = y * hw.fondo_escala_rx / math.sqrt(10 ** ((hw.p_fs_rx0_dbm - g) / 10))
        if L.iq_ganancia_db or L.iq_fase_deg:
            gi = 10 ** (L.iq_ganancia_db / 20)
            ph = np.deg2rad(L.iq_fase_deg)
            y = y.real + 1j * gi * (y.imag * np.cos(ph) + y.real * np.sin(ph))
        y = y + L.dc * hw.fondo_escala_rx
        lim = hw.fondo_escala_rx
        y = np.clip(y.real, -lim, lim - 1) + 1j * np.clip(y.imag, -lim, lim - 1)
        return (np.round(y.real) + 1j * np.round(y.imag)).astype(np.complex64)


def par(canal: Canal | None = None, **kw_canal) -> tuple[Pluto, Pluto, Canal]:
    """(tx, rx, canal): dos Plutos que comparten un ``Canal``. ``kw_canal`` va a ``Canal``."""
    if canal is not None and kw_canal:
        raise TypeError("pasar canal o argumentos de Canal, no ambos")
    canal = canal if canal is not None else Canal(**kw_canal)
    return Pluto("emu:tx", canal), Pluto("emu:rx", canal), canal
