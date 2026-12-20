"""Enlace forward (texto, Manchester con portadora residual) sobre dos Plutos emulados.

La Eb/N0 sale de la pérdida del canal y de las ganancias (cda.sdr.radio), no se elige.
"""

import numpy as np
import pytest

from cda import fuente
from cda.modulacion import filtro_bordes, transmitir
from cda.recepcion import pb_teorica, wilson
from cda.sdr import (EBN0_MIN_DB, FS_MIN_SIN_FIR, ConfigRadio, Enlace, ParametrosManchester, TramaManchester,
                     crear_par, elegir_ganancias, ensayo_ber, falsas_alarmas, medir_ebn0, perdida_para_ebn0,
                     presupuesto, verificar_fs)

BUF = 2**19
# Parámetros exactos del Lab (L = 8, fs = 512 kSps), con FI y búsqueda que entran en fs/2.
# Sirven para comparar con el Lab; el hardware no puede muestrear a 512 kSps.
P_LAB = dict(L=8, f_if=100e3, busqueda_cfo=60e3)
RADIO_MAX = ConfigRadio(ganancia_tx_db=0, ganancia_rx_db=71)


def _par(p, perdida_db, **kw):
    radio, pres, _ = elegir_ganancias(p, perdida_db)
    tx, rx, canal = crear_par("emu", p, radio, perdida_db=perdida_db, rx_buffer=BUF, **kw)
    return tx, rx, canal, radio, pres


def test_parametros_son_los_del_lab_salvo_L():
    p, lab = ParametrosManchester(), ParametrosManchester(**P_LAB)
    assert (p.rb, p.alpha, p.span, p.beta_deg, p.fc) == (32_000, 0.35, 6, 60.0, 437.1e6)
    with pytest.raises(ValueError):
        verificar_fs(lab.fs)                     # 512 kSps < 520.833 kSps: imposible en el AD9363
    assert p.fs == 2_560_000 >= FS_MIN_SIN_FIR and p.L % 8 == 0
    verificar_fs(p.fs)


def test_trama_usa_el_filtro_de_bordes_del_lab():
    for p in (ParametrosManchester(**P_LAB), ParametrosManchester()):
        np.testing.assert_array_equal(TramaManchester(p).h, filtro_bordes(p.alpha, p.span, p.L))


@pytest.mark.parametrize("L", [8, 40])
def test_senal_igual_al_modelo_del_lab(L):
    """En el núcleo, la IQ de la trama es la del transmisor de los Labs 2/3 (salvo escala)."""
    p = ParametrosManchester(**P_LAB) if L == 8 else ParametrosManchester()
    t = TramaManchester(p)
    payload = np.random.default_rng(1).integers(0, 2, p.bits_payload).astype(np.uint8)
    s = t.construir(payload)
    lab = transmitir(t.bits_trama(payload), t.h, p.beta_deg, L=L)["iq"]
    ini, fin = len(t.h), len(s) - len(t.h)
    k = np.mean(s[ini:fin].real) / np.mean(lab[ini:fin].real)
    np.testing.assert_allclose(s[ini:fin], k * lab[ini:fin], atol=1e-12)


def test_L40_contiene_la_grilla_del_lab():
    """Con L = 40 = 5·8, tomar una muestra cada 5 da la señal del Lab con L = 8.

    La rama de datos coincide en forma; su escala difiere un 0.25 % porque el RRC
    muestreado y normalizado a suma 1 no tiene la misma ganancia con 241 y 49 coeficientes.
    """
    p40, p8 = ParametrosManchester(), ParametrosManchester(**P_LAB)
    payload = np.random.default_rng(2).integers(0, 2, p40.bits_payload).astype(np.uint8)
    s40, s8 = TramaManchester(p40).construir(payload), TramaManchester(p8).construir(payload)
    d40, d8 = s40[::5].imag, s8.imag
    np.testing.assert_allclose(d40 / np.std(d40), d8 / np.std(d8), atol=2e-3)
    assert np.std(d40) / s40.real.mean() == pytest.approx(np.std(d8) / s8.real.mean(), rel=5e-3)


@pytest.mark.parametrize("fc, ppm", [(437.1e6, (0.5, -0.5)), (437.1e6, (-0.5, 0.5)), (437.1e6, (25, -25)),
                                     (2.44e9, (0.5, -0.5)), (2.44e9, (25, -25))])
def test_cfo_y_ber_cero(fc, ppm):
    p = ParametrosManchester(fc=fc)
    assert p.presupuesto_offsets(*ppm)["cfo_en_rango"]
    tx, rx, canal, radio, _ = _par(p, 60, ppm_tx=ppm[0], ppm_rx=ppm[1], seed=3)
    r = ensayo_ber(tx, rx, p, n_tramas=4, canal=canal, radio=radio)
    assert r["tasa_deteccion"] == 1 and r["errores"] == 0
    assert r["error_cfo_max_hz"] < 20


def test_presupuesto_coincide_con_la_medida():
    p = ParametrosManchester()
    for perdida in (90, 115):
        tx, rx, _, radio, pres = _par(p, perdida, seed=6)
        assert medir_ebn0(tx, rx, p, radio, n_buffers=3)["ebn0_db"] == pytest.approx(pres["ebn0_ruido_db"], abs=0.5)


def test_ber_contra_teoria_del_lab3():
    """Pérdida ajustada para Eb/N0 = 5 dB: pérdida < 0.5 dB frente a Q(√(2 sin²β Eb/N0))."""
    p = ParametrosManchester()
    perdida = perdida_para_ebn0(p, 5.0, RADIO_MAX)
    eb = presupuesto(p, perdida, RADIO_MAX)["ebn0_db"]
    tx, rx, canal = crear_par("emu", p, RADIO_MAX, perdida_db=perdida, seed=7, rx_buffer=BUF)
    r = ensayo_ber(tx, rx, p, n_tramas=20, canal=canal, radio=RADIO_MAX)
    assert r["tasa_deteccion"] == 1
    lo, hi = wilson(r["errores"], r["bits"])
    assert hi >= pb_teorica(eb, p.beta_deg)
    assert lo <= pb_teorica(eb - 0.5, p.beta_deg)


def test_texto_sin_errores_con_ebn0_minima():
    """Requisito de los labs: con Eb/N0 = 10 dB el texto llega sin errores.

    La pérdida del canal se ajusta para que el presupuesto dé exactamente el mínimo;
    con ganancias al máximo, es el peor caso del enlace.
    """
    p = ParametrosManchester()
    perdida = perdida_para_ebn0(p, EBN0_MIN_DB, RADIO_MAX)
    assert presupuesto(p, perdida, RADIO_MAX)["ebn0_db"] == pytest.approx(EBN0_MIN_DB, abs=0.01)
    texto = b"MODO=ROVER\nVELOCIDAD=12.5\nPARCHE=NAVEGACION\n" * 6
    tx, rx, _ = crear_par("emu", p, RADIO_MAX, perdida_db=perdida, ppm_tx=0.5, ppm_rx=-0.5,
                          seed=21, rx_buffer=BUF)
    res = Enlace(tx, rx, p, RADIO_MAX, tramas_por_lote=2).enviar(fuente.texto_a_bits(texto))
    assert res.completo and res.crc_fallidos == 0
    assert fuente.bits_a_texto(res.bits) == texto
    assert np.median(res.ebn0_db) == pytest.approx(EBN0_MIN_DB, abs=1.0)   # la EVM lo confirma


def test_sin_falsas_alarmas():
    p = ParametrosManchester()
    tx, rx, *_ = _par(p, 60, seed=9)
    assert falsas_alarmas(rx, p, n_buffers=8, sdr_tx=tx)["falsas_alarmas"] == 0


def test_portadora_lejos_de_dc_con_baja_fi():
    p = ParametrosManchester()
    tx, rx, *_ = _par(p, 60, seed=1)
    assert tx.tx_lo - rx.rx_lo == p.f_if
