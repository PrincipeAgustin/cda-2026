"""El modelo físico del emulador: ruido, conversores, relojes, ganancias y conexiones."""

from __future__ import annotations

import math

import numpy as np
import pytest

from plutoemu import Canal, Hardware, Pluto, par, perdida_espacio_libre
from plutoemu.hardware import K_DBM_HZ

FS = 4_000_000
FC = 915_000_000


def _config(*plutos, grx=30.0, gtx=-10.0, n=2**14, modo="manual"):
    for s in plutos:
        s.sample_rate = FS
        s.rx_lo = s.tx_lo = FC
        s.rx_rf_bandwidth = s.tx_rf_bandwidth = FS
        s.rx_buffer_size = n
        s.tx_cyclic_buffer = True
        s.gain_control_mode_chan0 = modo
        s.rx_hardwaregain_chan0 = grx
        s.tx_hardwaregain_chan0 = gtx


def _tono(f, n=4000, amp=2**14):
    return amp * np.exp(2j * np.pi * f * np.arange(n) / FS)


def _p(y):
    return float(np.mean(np.abs(y.astype(complex)) ** 2))


def _escala_adc(hw, g):
    """Cuentas² por mW a la entrada con ganancia RX g."""
    return hw.fondo_escala_rx**2 / 10 ** ((hw.p_fs_rx0_dbm - g) / 10)


def test_piso_de_ruido_es_ktnf_fs():
    tx, rx, canal = par(seed=1)
    _config(tx, rx, grx=60.0)
    hw = canal.hardware
    n_mw = 10 ** ((K_DBM_HZ + 10 * math.log10(hw.temperatura_k) + hw.nf_db + 10 * math.log10(FS)) / 10)
    esperado = n_mw * _escala_adc(hw, 60.0) + 2 / 12          # más el redondeo del ADC
    medido = np.mean([_p(rx.rx()) for _ in range(10)])
    assert 10 * math.log10(medido / esperado) == pytest.approx(0.0, abs=0.1)
    # el ruido escala con fs
    rx.sample_rate = FS // 4
    medido4 = np.mean([_p(rx.rx()) for _ in range(10)])
    assert 10 * math.log10(medido / medido4) == pytest.approx(10 * math.log10(4), abs=0.2)


def test_potencia_absoluta_de_un_tono():
    """Tono a fondo de escala, atenuación 0 dB: llega P_FS_TX − L dBm."""
    tx, rx, canal = par(perdida_db=60.0, seed=2)
    _config(tx, rx, grx=20.0, gtx=0.0)
    tx.tx(_tono(100e3))
    hw = canal.hardware
    esperado = 10 ** ((hw.p_fs_tx_dbm - 60.0) / 10) * _escala_adc(hw, 20.0)
    assert 10 * math.log10(_p(rx.rx()) / esperado) == pytest.approx(0.0, abs=0.1)


def test_la_potencia_sigue_a_la_perdida_y_a_la_atenuacion():
    tx, rx, canal = par(perdida_db=50.0, seed=3)
    _config(tx, rx, grx=10.0)
    tx.tx(_tono(50e3))
    p50 = _p(rx.rx())
    canal.perdida_db = 60.0
    p60 = _p(rx.rx())
    tx.tx_hardwaregain_chan0 = -20.0
    p60b = _p(rx.rx())
    assert 10 * math.log10(p50 / p60) == pytest.approx(10.0, abs=0.1)
    assert 10 * math.log10(p60 / p60b) == pytest.approx(10.0, abs=0.1)


def test_adc_recorta_y_redondea_a_12_bits():
    tx, rx, _ = par(perdida_db=0.0, seed=4)
    _config(tx, rx, grx=71.0, gtx=0.0)
    tx.tx(_tono(10e3))
    y = rx.rx()
    assert y.dtype == np.complex64
    for parte in (y.real, y.imag):
        assert parte.min() == -2048 and parte.max() == 2047
        assert np.all(parte == np.round(parte))
    assert np.mean(np.abs(y.real) >= 2047) > 0.3


def test_dac_recorta_a_fondo_de_escala():
    tx, rx, canal = par(seed=5)
    _config(tx, rx)
    tx.tx(np.full(100, 5 * 2**14 * (1 - 1j)))
    assert np.all(canal.tx_cuentas == 2**14 * (1 - 1j))


def test_cfo_y_sro_desde_los_ppm():
    tx, rx, canal = par(perdida_db=30.0, ppm_tx=+2.0, ppm_rx=-3.0, seed=6)
    _config(tx, rx, grx=0.0)
    tx.tx(np.full(1000, 2**13 + 0j))                          # portadora sin modular
    assert canal.cfo == pytest.approx(FC * 5e-6)
    assert canal.sro == pytest.approx(1.000002 / 0.999997 - 1)
    y = rx.rx().astype(complex)
    f = np.angle(np.sum(y[1:] * np.conj(y[:-1]))) * FS / (2 * np.pi)
    assert f == pytest.approx(canal.cfo, abs=5.0)
    # con el LO de RX corrido, el offset incluye la diferencia nominal (FI)
    rx.rx_lo = FC - 100_000
    y = rx.rx().astype(complex)
    f = np.angle(np.sum(y[1:] * np.conj(y[:-1]))) * FS / (2 * np.pi)
    assert f == pytest.approx(100_000 + canal.cfo, abs=5.0)


def test_sro_estira_la_forma_de_onda():
    """Un tono de f Hz en el TX llega a f·(1+ε_tx)/(1+ε_rx) más el CFO (ppm exagerados para verlo)."""
    tx, rx, canal = par(perdida_db=30.0, ppm_tx=1000.0, ppm_rx=0.0, seed=7)
    _config(tx, rx, grx=0.0)
    f0 = 100e3
    tx.tx(_tono(f0, amp=2**13))                                # 100 ciclos exactos
    y = rx.rx().astype(complex)
    # pendiente de la fase: la interpolación lineal modula la amplitud y sesga el estimador por producto
    f = np.polyfit(np.arange(len(y)), np.unwrap(np.angle(y)), 1)[0] * FS / (2 * np.pi)
    assert f - canal.cfo == pytest.approx(f0 * (1 + canal.sro), abs=2.0)
    assert f - canal.cfo - f0 == pytest.approx(100.0, abs=2.0)


def test_agc_lleva_la_entrada_a_menos_12_dbfs():
    tx, rx, canal = par(perdida_db=70.0, seed=8)
    _config(tx, rx, modo="slow_attack", grx=5.0)
    tx.tx(_tono(200e3))
    y = rx.rx()
    assert 10 * math.log10(_p(y) / 2048.0**2) == pytest.approx(-12.0, abs=0.2)
    assert rx.rx_hardwaregain_chan0 == pytest.approx(canal.ganancia_rx_agc)
    assert rx.rx_hardwaregain_chan0 != 5.0
    rx.gain_control_mode_chan0 = "manual"                    # vuelve la ganancia manual escrita
    assert rx.rx_hardwaregain_chan0 == 5.0


def test_un_solo_pluto_transmite_y_recibe():
    sdr = Pluto(canal=Canal(perdida_db=50.0, ppm_tx=1.0, ppm_rx=1.0, seed=9))
    _config(sdr)
    ruido = _p(sdr.rx())
    sdr.tx(_tono(100e3))
    assert _p(sdr.rx()) > 100 * ruido
    assert sdr.canal.cfo == 0.0                                # un oscilador: ppm_tx = ppm_rx
    sdr.tx_destroy_buffer()
    assert _p(sdr.rx()) < 2 * ruido


def test_dos_plutos_comparten_el_canal():
    tx, rx, canal = par(perdida_db=50.0, seed=10)
    _config(tx, rx)
    assert tx.canal is rx.canal is canal
    tx.tx(_tono(100e3))
    p = _p(rx.rx())
    rx.tx_hardwaregain_chan0 = -89.75                          # la atenuación del RX no cuenta
    assert 10 * math.log10(_p(rx.rx()) / p) == pytest.approx(0.0, abs=0.1)
    rx.tx_destroy_buffer()                                     # no apaga el TX del otro
    assert canal.tx_cuentas is not None
    tx.tx_destroy_buffer()
    assert canal.tx_cuentas is None


def test_lo_ultimo_transmitido_manda():
    a, b, canal = par(perdida_db=50.0, seed=11)
    _config(a, b)
    a.tx(_tono(100e3))
    b.tx_hardwaregain_chan0 = -30.0
    b.tx(_tono(100e3))
    assert canal.transmisor is b
    p_b = _p(a.rx())
    a.tx(_tono(100e3))
    assert 10 * math.log10(_p(b.rx()) / p_b) == pytest.approx(20.0, abs=0.2)


def test_misma_semilla_mismas_muestras():
    def corrida():
        tx, rx, _ = par(perdida_db=60.0, seed=12, multipath=[1, 0.1j], ruido_fase_rad2=1e-6)
        _config(tx, rx)
        tx.tx(_tono(70e3))
        return rx.rx()
    assert np.array_equal(corrida(), corrida())


def test_ancho_evm_por_defecto_es_el_ancho_rf_del_tx():
    def corrida(**kw):
        tx, rx, _ = par(perdida_db=40.0, seed=13, **kw)
        _config(tx, rx)
        tx.tx_rf_bandwidth = 1_000_000
        tx.tx(_tono(70e3))
        return rx.rx()
    assert np.array_equal(corrida(), corrida(ancho_evm_hz=1_000_000))
    assert not np.array_equal(corrida(), corrida(ancho_evm_hz=4_000_000))


def _ruido_relativo_db(y):
    """Potencia de la fluctuación alrededor de la media, relativa a la media al cuadrado [dB]."""
    m = np.mean(y)
    return 10 * math.log10(np.mean(np.abs(y - m) ** 2) / np.abs(m) ** 2)


def test_piso_de_evm_del_tx():
    """Sin ruido térmico, el ruido del TX en la banda B queda EVM dB debajo de la señal.

    El retardo fraccional por interpolación lineal promedia muestras vecinas de ese ruido
    blanco: su potencia baja un factor (1−u)² + u², entre 0 y −3 dB según la fracción u.
    """
    hw = Hardware(nf_db=-100.0)                               # RX sin ruido
    tx, rx, _ = par(perdida_db=40.0, ppm_tx=0.0, ppm_rx=0.0, seed=14, hardware=hw, ancho_evm_hz=FS)
    _config(tx, rx, grx=20.0)
    tx.tx(np.full(4000, 2**13 + 0j))
    r = [_ruido_relativo_db(rx.rx().astype(complex)) for _ in range(20)]
    assert hw.evm_tx_db - 3.1 < min(r) and max(r) < hw.evm_tx_db + 0.2
    assert max(r) > hw.evm_tx_db - 0.5                         # alguna lectura con u ≈ 0


def test_ruido_tx_relativo_a_la_potencia_del_buffer():
    hw = Hardware(nf_db=-100.0, evm_tx_db=None)
    tx, rx, _ = par(perdida_db=40.0, ppm_tx=0.0, ppm_rx=0.0, seed=15, hardware=hw, ruido_tx_rel_db=-25.0)
    _config(tx, rx, grx=20.0)
    tx.tx(np.full(4000, 2**13 + 0j))
    r = [_ruido_relativo_db(rx.rx().astype(complex)) for _ in range(20)]
    assert -28.1 < min(r) and max(r) < -24.8
    assert max(r) > -25.5


def test_tx_no_ciclico_no_esta_modelado():
    sdr = Pluto()
    assert sdr.tx_cyclic_buffer is False
    with pytest.raises(NotImplementedError):
        sdr.tx(np.ones(16))


def test_valores_iniciales_como_adi():
    sdr = Pluto()
    assert sdr.uri == "emu:" and isinstance(sdr.canal, Canal)
    assert (sdr.sample_rate, sdr.rx_lo, sdr.tx_lo) == (2_500_000, 2_400_000_000, 2_400_000_000)
    assert (sdr.rx_rf_bandwidth, sdr.tx_rf_bandwidth, sdr.rx_buffer_size) == (2_000_000, 2_000_000, 1024)
    assert sdr.gain_control_mode_chan0 == "slow_attack" and sdr.tx_hardwaregain_chan0 == -10.0
    assert len(sdr.rx()) == 1024


def test_puerto_rx_sin_enrutar():
    canal = Canal(perdida_db=40.0, seed=16)
    tx = Pluto(canal=canal)
    rx = Pluto(canal=canal, puerto_rx_sin_enrutar=True)
    _config(tx, rx)
    tx.tx(_tono(100e3))
    assert rx._get_iio_attr_str("voltage0", "rf_port_select", False) == "A_BALANCED"
    sin = _p(rx.rx())
    rx._set_iio_attr("voltage0", "rf_port_select", False, "A_BALANCED")
    assert _p(rx.rx()) > 100 * sin
    with pytest.raises(OSError):
        rx._set_iio_attr("voltage0", "rf_port_select", False, "B_BALANCED")
    with pytest.raises(NotImplementedError):
        rx._set_iio_attr("voltage0", "gain_control_mode", False, "manual")


def test_par_no_mezcla_canal_y_argumentos():
    with pytest.raises(TypeError):
        par(Canal(), perdida_db=10.0)


def test_hardware_por_defecto():
    hw = Hardware()
    assert (hw.p_fs_tx_dbm, hw.nf_db, hw.p_fs_rx0_dbm, hw.evm_tx_db) == (7.0, 3.0, -5.0, -34.0)
    assert hw.snr_cuantizacion_db == pytest.approx(74.0, abs=0.1)
    with pytest.raises(AttributeError):
        hw.nf_db = 5.0


def test_perdida_espacio_libre():
    assert perdida_espacio_libre(1000.0, 915e6) == pytest.approx(91.67, abs=0.01)
    assert perdida_espacio_libre(1000.0, 915e6, 2.0, 3.0, 1.0) == pytest.approx(87.67, abs=0.01)
    with pytest.warns(UserWarning):
        perdida_espacio_libre(0.15, 915e6)
    with pytest.raises(ValueError):
        perdida_espacio_libre(0.0, 915e6)
