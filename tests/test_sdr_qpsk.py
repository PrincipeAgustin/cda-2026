"""Enlace de retorno (audio, QPSK) sobre dos Plutos emulados.

La Eb/N0 no se elige: sale de la pérdida del canal y de las ganancias (cda.sdr.radio). Los
tests fijan la pérdida (lo que por aire es la distancia entre antenas) y verifican el presupuesto.
El barrido completo está en `uv run cda-validar`.
"""

import sys
import types

import numpy as np
import pytest

from cda import fuente
from cda.sdr import (EBN0_MIN_DB, FS_MIN_SIN_FIR, CapaEnlace, ConfigRadio, Enlace, ParametrosQPSK, Receptor,
                     Trama, configurar, crc16_ccitt, crear_par, elegir_ganancias, ensayo_ber, estimar_frecuencia,
                     falsas_alarmas, medir_ebn0, medir_ppm, perdida_espacio_libre, perdida_para_ebn0,
                     presupuesto, tono_cw, verificar_fs)


def _bits(p, seed=7):
    return np.random.default_rng(seed).integers(0, 2, p.bits_payload).astype(np.uint8)


def _par(p, perdida_db, **kw):
    """Par emulado con las ganancias elegidas para esa pérdida."""
    radio, pres, _ = elegir_ganancias(p, perdida_db)
    tx, rx, canal = crear_par("emu", p, radio, perdida_db=perdida_db, **kw)
    return tx, rx, canal, radio, pres


def test_parametros_son_los_del_lab():
    p = ParametrosQPSK()
    assert (p.sps, p.span, p.beta, p.rb, p.fc) == (8, 6, 0.35, 2_048_000, 401.6e6)
    assert p.fs == 8_192_000 >= FS_MIN_SIN_FIR          # factible sin FIR de decimación
    verificar_fs(p.fs)


def test_limites_de_frecuencia_de_muestreo():
    with pytest.raises(ValueError):
        verificar_fs(512e3)                              # Manchester del Lab: debajo del mínimo
    with pytest.warns(UserWarning):
        verificar_fs(1.024e6)                            # factible solo con FIR


def test_trama_largo_y_pico():
    p = ParametrosQPSK()
    t = Trama(p)
    x = t.construir(_bits(p))
    n_sym = p.stf_sym + p.ltf_sym + p.payload_sym + p.gap_sym
    assert len(x) == t.largo == n_sym * p.sps + len(t.rrc) - 1
    assert np.max(np.abs(np.r_[x.real, x.imag])) == pytest.approx(1.0)


def test_referencia_40db_ber_cero():
    """Pérdida de referencia 40 dB, ppm = 0: BER = 0."""
    p = ParametrosQPSK()
    tx, rx, canal, radio, pres = _par(p, 40, ppm_tx=0, ppm_rx=0, seed=1)
    assert pres["cumple"] and not pres["satura_adc"]
    r = ensayo_ber(tx, rx, p, n_tramas=10, canal=canal, radio=radio)
    assert r["tasa_deteccion"] == 1 and r["errores"] == 0


@pytest.mark.parametrize("fc", [401.6e6, 2.44e9])
@pytest.mark.parametrize("ppm", [(0.5, -0.5), (-0.5, 0.5), (25, -25), (-25, 25)])
def test_cfo_sro(fc, ppm):
    """Pluto+ (±0.5 ppm) y robustez (±25 ppm). Con fs = 8.192 MSps el CFO grueso cubre ±256 kHz."""
    p = ParametrosQPSK(fc=fc)
    assert p.presupuesto_offsets(*ppm)["cfo_en_rango_grueso"]
    tx, rx, canal, radio, _ = _par(p, 60, ppm_tx=ppm[0], ppm_rx=ppm[1], seed=3)
    r = ensayo_ber(tx, rx, p, n_tramas=8, canal=canal, radio=radio)
    assert r["tasa_deteccion"] == 1 and r["errores"] == 0
    assert r["error_cfo_max_hz"] < 1000


def test_ltf_corto_para_el_cfo_fino_se_rechaza():
    """Con 16 símbolos por mitad u[:-32] queda vacío y el CFO fino daba 0.0 sin avisar."""
    with pytest.raises(ValueError, match="ltf_mitad_sym=16"):
        Receptor(ParametrosQPSK(ltf_mitad_sym=16))


@pytest.mark.parametrize("mitad", [32, 64])
def test_ltf_valido_estima_cfo_fino(mitad):
    p = ParametrosQPSK(ltf_mitad_sym=mitad)
    Receptor(p)
    tx, rx, canal, radio, _ = _par(p, 60, ppm_tx=25, ppm_rx=-25, seed=3)
    r = ensayo_ber(tx, rx, p, n_tramas=4, canal=canal, radio=radio)
    assert r["tasa_deteccion"] == 1 and r["errores"] == 0
    assert r["error_cfo_max_hz"] < 1000


def test_parametros_de_la_referencia_tambien_sincronizan():
    p = ParametrosQPSK.referencia()
    with pytest.warns(UserWarning):                       # 1 MSps necesita el FIR
        tx, rx, canal, radio, _ = _par(p, 60, seed=5)
    r = ensayo_ber(tx, rx, p, n_tramas=8, canal=canal, radio=radio)
    assert r["tasa_deteccion"] == 1 and r["errores"] == 0


@pytest.mark.parametrize("perdida", [40, 80, 95, 100])
def test_presupuesto_coincide_con_la_medida(perdida):
    """La Eb/N0 del presupuesto es la que mide el bring-up (ruido con TX apagado/encendido)."""
    p = ParametrosQPSK()
    tx, rx, _, radio, pres = _par(p, perdida, seed=8)
    m = medir_ebn0(tx, rx, p, radio)
    assert m["ebn0_db"] == pytest.approx(pres["ebn0_ruido_db"], abs=0.5)


def test_ganancia_configurable_no_normalizada():
    """El backoff y la ganancia de TX cambian el nivel recibido dB a dB; no hay normalización."""
    p = ParametrosQPSK()
    niveles = []
    for radio in (ConfigRadio(), ConfigRadio(backoff_tx_db=-6), ConfigRadio(ganancia_tx_db=-16)):
        tx, rx, _ = crear_par("emu", p, radio, perdida_db=40, seed=2)
        tx.tx(Trama(p).construir(_bits(p)) * radio.amplitud_tx(tx.canal.hardware))
        r = rx.rx()
        niveles.append(10 * np.log10(np.mean(np.abs(r) ** 2)))
    assert niveles[0] - niveles[1] == pytest.approx(6, abs=0.3)
    assert niveles[0] - niveles[2] == pytest.approx(6, abs=0.3)
    with pytest.raises(ValueError):
        ConfigRadio(backoff_tx_db=1).amplitud_tx(tx.canal.hardware)


def test_elegir_ganancias():
    p = ParametrosQPSK()
    radio, pres, avisos = elegir_ganancias(p, 40)          # pérdida de referencia 40 dB
    assert pres["cumple"] and pres["nivel_adc_ok"] and not avisos
    radio, pres, avisos = elegir_ganancias(p, 130)         # pérdida que ningún ajuste salva
    assert not pres["cumple"] and any("reducir la pérdida" in a for a in avisos)
    assert radio.ganancia_tx_db == 0                       # ya subió el TX al máximo


def test_requisito_ebn0_cumplido_da_ber_cero():
    """Con la pérdida máxima que todavía da Eb/N0 = 10 dB + 3 dB de margen: BER = 0."""
    p = ParametrosQPSK()
    radio = ConfigRadio(ganancia_tx_db=0, ganancia_rx_db=71)
    perdida = perdida_para_ebn0(p, EBN0_MIN_DB + 3, radio)
    tx, rx, canal = crear_par("emu", p, radio, perdida_db=perdida, seed=12)
    r = ensayo_ber(tx, rx, p, n_tramas=20, canal=canal, radio=radio)
    assert presupuesto(p, perdida, radio)["ebn0_db"] == pytest.approx(13, abs=0.01)
    assert r["tasa_deteccion"] == 1 and r["errores"] == 0


def test_falsas_alarmas_solo_ruido():
    p = ParametrosQPSK()
    tx, rx, *_ = _par(p, 60, seed=9)
    assert falsas_alarmas(rx, p, n_buffers=50, sdr_tx=tx)["falsas_alarmas"] == 0


def test_dc_offset_y_multipath_leve():
    p = ParametrosQPSK()
    tx, rx, canal, radio, _ = _par(p, 60, seed=11, dc=0.02 + 0.01j, multipath=np.array([1, 0, 0.15j]))
    r = ensayo_ber(tx, rx, p, n_tramas=8, canal=canal, radio=radio)
    assert r["tasa_deteccion"] == 1 and r["ber"] < 1e-3


def test_medir_ppm_con_tono():
    p = ParametrosQPSK()
    assert estimar_frecuencia(tono_cw(12_345.0, 4096, p.fs), p.fs) == pytest.approx(12_345.0, abs=20)
    tx, rx, canal, radio, _ = _par(p, 60, ppm_tx=0.4, ppm_rx=-0.3, seed=2, rx_buffer=2**16)
    m = medir_ppm(tx, rx, p, radio=radio)
    assert m["ppm_diferencia"] == pytest.approx(0.7, abs=0.05)
    assert m["dentro_especificacion_pluto_plus"]


def test_crc_vector_conocido():
    bits = np.unpackbits(np.frombuffer(b"123456789", np.uint8))
    assert crc16_ccitt(bits) == 0x29B1


def test_capa_enlace_ida_y_vuelta_y_crc():
    capa = CapaEnlace(ParametrosQPSK())
    bits = np.random.default_rng(0).integers(0, 2, 3 * capa.bits_datos + 17).astype(np.uint8)
    paq = capa.paquetizar(bits)
    assert len(paq) == 4
    partes = [capa.despaquetizar(x) for x in paq]
    assert [s for s, *_ in partes] == [0, 1, 2, 3]
    np.testing.assert_array_equal(np.concatenate([d for *_, d in partes]), bits)
    roto = paq[1].copy()
    roto[100] ^= 1
    assert capa.despaquetizar(roto) is None


def test_audio_por_el_enlace_de_retorno():
    """Lab 1 (ley μ + CCSDS) → QPSK → Plutos → Lab 1 inverso: el audio llega idéntico."""
    p = ParametrosQPSK()
    t = np.arange(800) / 16_000
    audio = 0.5 * np.sin(2 * np.pi * 440 * t)
    bits = fuente.audio_a_bits(audio)
    tx, rx, _, radio, _ = _par(p, 80, seed=4)
    res = Enlace(tx, rx, p, radio).enviar(bits)
    assert res.completo and res.crc_fallidos == 0
    np.testing.assert_array_equal(fuente.bits_a_audio(res.bits), fuente.bits_a_audio(bits))


def test_receptor_varias_tramas_por_buffer():
    p = ParametrosQPSK()
    t = Trama(p)
    lote = t.construir_lote([_bits(p, s) for s in range(3)])
    trs = Receptor(p).recibir_todas(np.tile(lote, 2) * 0.5)
    assert len(trs) >= 3


def test_perdida_espacio_libre_10_m():
    """L_EL(10 m) a 401,6 MHz = 20·log10(4π·d/λ), λ = c/fc."""
    fc = 401.6e6
    esperado = 20 * np.log10(4 * np.pi * 10 / (299792458.0 / fc))
    assert perdida_espacio_libre(10.0, fc) == pytest.approx(esperado, abs=1e-9)
    assert perdida_espacio_libre(10.0, fc) == pytest.approx(44.5, abs=0.1)


def test_perdida_espacio_libre_ganancias_y_desadaptacion():
    """Las ganancias de antena restan y la pérdida por desadaptación suma."""
    base = perdida_espacio_libre(10.0, 401.6e6)
    assert perdida_espacio_libre(10.0, 401.6e6, ganancia_tx_dbi=2, ganancia_rx_dbi=3) == pytest.approx(base - 5)
    assert perdida_espacio_libre(10.0, 401.6e6, perdida_desadaptacion_db=6) == pytest.approx(base + 6)


def test_perdida_espacio_libre_campo_cercano_avisa():
    """Con d < λ (≈0,75 m) la fórmula no vale: avisa que hay que medir."""
    with pytest.warns(UserWarning, match="campo cercano"):
        perdida_espacio_libre(0.3, 401.6e6)


def test_perdida_espacio_libre_distancia_invalida():
    with pytest.raises(ValueError):
        perdida_espacio_libre(0.0, 401.6e6)
    with pytest.raises(ValueError):
        perdida_espacio_libre(-1.0, 401.6e6)


def test_un_solo_pluto_como_tx_y_rx_no_apaga_el_tx():
    s = types.SimpleNamespace(_set_iio_attr=lambda *a: None)
    radio = ConfigRadio(ganancia_tx_db=-20.0)
    configurar(s, s, ParametrosQPSK(), radio)
    assert s.tx_hardwaregain_chan0 == radio.ganancia_tx_db


def test_crear_par_hw_con_misma_uri_construye_un_solo_pluto(monkeypatch):
    creados = []

    class FakePluto(types.SimpleNamespace):
        def __init__(self, uri):
            super().__init__(uri=uri)
            creados.append(uri)

        def _set_iio_attr(self, *a):
            pass

    monkeypatch.setitem(sys.modules, "adi", types.SimpleNamespace(Pluto=FakePluto))
    monkeypatch.setitem(sys.modules, "iio", types.SimpleNamespace(Context=lambda uri: types.SimpleNamespace(
        find_device=lambda n: types.SimpleNamespace(channels=[None] * 2))))   # firmware 1R1T
    tx, rx, canal = crear_par("hw", uri_tx="ip:1.2.3.4", uri_rx="ip:1.2.3.4")
    assert tx is rx and canal is None and creados == ["ip:1.2.3.4"]
    tx, rx, _ = crear_par("hw", uri_tx="ip:1.2.3.4", uri_rx="ip:1.2.3.5")
    assert tx is not rx


def test_emu_sin_escribir_el_puerto_rx_no_llega_senal():
    p = ParametrosQPSK()
    tx, rx, _, _, _ = _par(p, 40.0)   # configurar escribe el puerto
    tx.tx(tono_cw(100e3, 8192, p.fs, 2**14))
    assert rx._get_iio_attr_str("voltage0", "rf_port_select", False) == "A_BALANCED"
    con = np.mean(np.abs(rx.rx()) ** 2)
    # clon del Pluto+: reporta A_BALANCED pero no enruta hasta escribirlo
    tx2, rx2, _, _, _ = _par(p, 40.0)
    rx2._rx_enrutado = False   # como si configurar no hubiera escrito el puerto
    tx2.tx(tono_cw(100e3, 8192, p.fs, 2**14))
    sin = np.mean(np.abs(rx2.rx()) ** 2)
    assert con > 100 * sin
    rx2._set_iio_attr("voltage0", "rf_port_select", False, "A_BALANCED")
    assert np.mean(np.abs(rx2.rx()) ** 2) > 100 * sin
    with pytest.raises(OSError):
        rx2._set_iio_attr("voltage0", "rf_port_select", False, "B_BALANCED")


def test_configurar_escribe_el_puerto_rx():
    escrituras = []
    s = types.SimpleNamespace(_set_iio_attr=lambda *a: escrituras.append(a))
    configurar(s, s, ParametrosQPSK())
    assert escrituras == [("voltage0", "rf_port_select", False, "A_BALANCED")]
