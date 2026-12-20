"""Perfil calibrado del Pluto+ a 915 MHz: los valores y lo que se midió con ellos."""

from __future__ import annotations

import math

import numpy as np
import pytest

from plutoemu import Hardware, par
from plutoemu.perfiles import CALIBRACION, canal_pluto_plus_915

FS = {"qpsk": 8_192_000, "manchester": 2_560_000}
FC = 915_000_000


def _config(tx, rx, fs, gtx=-10.0):
    for s in (tx, rx):
        s.sample_rate = fs
        s.rx_lo = s.tx_lo = FC
        s.rx_rf_bandwidth = s.tx_rf_bandwidth = fs
        s.rx_buffer_size = 2**14
        s.tx_cyclic_buffer = True
        s.gain_control_mode_chan0 = "manual"
        s.rx_hardwaregain_chan0 = 60.0
    tx.tx_hardwaregain_chan0 = gtx


def _dbfs(y):
    return 10 * math.log10(np.mean(np.abs(y.astype(complex)) ** 2) / 2048.0**2)


@pytest.mark.parametrize("modem", ["qpsk", "manchester"])
def test_valores_del_perfil(modem):
    c = canal_pluto_plus_915(modem, FS[modem], seed=1)
    cal = CALIBRACION[modem]
    assert c.perdida_db == cal["perdida_db"]
    assert c.hardware.evm_tx_db is None
    assert c.hardware.p_fs_rx0_dbm == cal["p_fs_rx0_dbm"]
    assert c.ruido_tx_rel_db == cal["ruido_tx_rel_db"]
    assert c.ppm_rx == 0.0 and c.ppm_tx == pytest.approx(cal["cfo_hz"] / FC * 1e6)
    assert c.ruido_fase_rad2 == pytest.approx(2 * math.pi * 0.087 / FS[modem])
    assert (c.multipath is None) == (modem == "manchester")


@pytest.mark.parametrize("modem, piso", [("qpsk", -40.34), ("manchester", -42.20)])
def test_ruido_con_tx_apagado_es_el_medido(modem, piso):
    tx, rx, _ = par(canal_pluto_plus_915(modem, FS[modem], seed=2))
    _config(tx, rx, FS[modem])
    assert np.mean([_dbfs(rx.rx()) for _ in range(10)]) == pytest.approx(piso, abs=0.3)


def test_oscilador_compartido():
    tx, rx, c = par(canal_pluto_plus_915("qpsk", FS["qpsk"], seed=3))
    _config(tx, rx, FS["qpsk"])
    tx.tx(np.ones(1000) * 2**13)
    assert c.cfo == pytest.approx(0.11)
    assert abs(c.sro) < 1e-9


def test_el_ruido_del_tx_sube_con_su_nivel():
    """Con el TX encendido el piso del GAP sube con la ganancia del TX: el ruido es proporcional a su potencia."""
    def piso(gtx):
        tx, rx, _ = par(canal_pluto_plus_915("qpsk", FS["qpsk"], seed=4, multipath=None))
        _config(tx, rx, FS["qpsk"], gtx)
        rx.rx_hardwaregain_chan0 = 50.0
        x = np.zeros(4096, complex)
        x[:2048] = 2**14                                       # mitad encendida, mitad GAP
        tx.tx(x)
        y = np.abs(rx.rx().astype(complex)) ** 2
        # la mitad de menor potencia es el GAP cuando la señal supera al ruido
        return 10 * math.log10(np.mean(np.sort(y)[: len(y) // 2]) / 2048.0**2)
    p60, p20, p0 = piso(-60.0), piso(-20.0), piso(0.0)
    assert p60 < p20 < p0
    assert p20 == pytest.approx(-50.3, abs=0.5)                # solo el ruido del RX
    assert p0 - p20 > 2.0


def test_cambios_pisan_el_perfil():
    hw = Hardware(nf_db=5.0)
    c = canal_pluto_plus_915("qpsk", FS["qpsk"], perdida_db=50.0, cfo_hz=100.0, hardware=hw, multipath=None)
    assert c.perdida_db == 50.0 and c.hardware is hw and c.multipath is None
    assert c.ppm_tx == pytest.approx(100.0 / FC * 1e6)
    c = canal_pluto_plus_915("qpsk", FS["qpsk"], ppm_tx=1.0, ppm_rx=-1.0)
    assert (c.ppm_tx, c.ppm_rx) == (1.0, -1.0)
    with pytest.raises(TypeError):
        canal_pluto_plus_915("qpsk", FS["qpsk"], cfo_hz=1.0, ppm_tx=1.0)
    with pytest.raises(ValueError):
        canal_pluto_plus_915("man", FS["qpsk"])


def test_misma_semilla_que_el_canal():
    def corrida():
        tx, rx, _ = par(canal_pluto_plus_915("manchester", FS["manchester"], seed=5))
        _config(tx, rx, FS["manchester"])
        tx.tx(np.ones(3000) * 2**13)
        return rx.rx()
    assert np.array_equal(corrida(), corrida())
