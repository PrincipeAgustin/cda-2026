"""Modo del Pluto (1R1T / 2R2T / auto) y silenciado del DDS en ``configurar``."""

from __future__ import annotations

import sys
import types

import numpy as np
import pytest

from plutoemu import Pluto, par

from cda.sdr import ConfigRadio, Hardware, ParametrosManchester, ParametrosQPSK, configurar, crear_par

URI = "ip:1.2.3.4"


class _Base(types.SimpleNamespace):
    def __init__(self, uri):
        super().__init__(uri=uri)

    def _set_iio_attr(self, *a):
        pass


class FakePluto(_Base):
    pass


class FakeAd9361(_Base):
    pass


def _fake_iio(n_canales, n_dds=12):
    def _dev(n):
        return types.SimpleNamespace(channels=[None] * n)

    class Contexto:
        def __init__(self, uri):
            self.uri = uri

        def find_device(self, nombre):
            return {"cf-ad9361-lpc": _dev(n_canales), "cf-ad9361-dds-core-lpc": _dev(n_dds)}.get(nombre)

    return types.SimpleNamespace(Context=Contexto)


@pytest.fixture
def fakes(monkeypatch):
    monkeypatch.delenv("PLUTO_MODO", raising=False)
    monkeypatch.setitem(sys.modules, "adi", types.SimpleNamespace(Pluto=FakePluto, ad9361=FakeAd9361))


def _crear(**kw):
    return crear_par("hw", uri_tx=URI, uri_rx=URI, **kw)


def test_modo_1r1t_usa_adi_pluto(fakes):
    tx, rx, _ = _crear(modo_pluto="1r1t")
    assert type(tx) is FakePluto and tx is rx


def test_modo_2r2t_usa_ad9361_con_canal_0_y_tx2_al_minimo(fakes):
    hw = Hardware()
    tx, rx, _ = _crear(modo_pluto="2r2t", hw=hw)
    assert type(tx) is FakeAd9361 and tx is rx
    assert tx.rx_enabled_channels == [0] and tx.tx_enabled_channels == [0]
    assert tx.tx_hardwaregain_chan1 == hw.rango_ganancia_tx[0]


@pytest.mark.parametrize("canales, clase", [(4, FakeAd9361), (2, FakePluto)])
def test_modo_auto_detecta_por_canales_del_rx(fakes, monkeypatch, canales, clase):
    monkeypatch.setitem(sys.modules, "iio", _fake_iio(canales))
    tx, _, _ = _crear()
    assert type(tx) is clase


def test_modo_auto_clon_1r1t_con_dds_de_12_canales(fakes, monkeypatch):
    # Caso medido en el Pluto+ clon: el DDS siempre tiene 12 canales, solo el RX cambia.
    monkeypatch.setitem(sys.modules, "iio", _fake_iio(2, n_dds=12))
    assert type(_crear()[0]) is FakePluto


def test_modo_auto_con_canales_inesperados_falla(fakes, monkeypatch):
    monkeypatch.setitem(sys.modules, "iio", _fake_iio(3))
    with pytest.raises(RuntimeError, match="3"):
        _crear()


def test_env_var_elige_modo_y_el_keyword_gana(fakes, monkeypatch):
    monkeypatch.setenv("PLUTO_MODO", "2r2t")
    assert type(_crear()[0]) is FakeAd9361
    assert type(_crear(modo_pluto="1r1t")[0]) is FakePluto


@pytest.mark.parametrize("via", ["kw", "env"])
def test_modo_invalido(fakes, monkeypatch, via):
    if via == "env":
        monkeypatch.setenv("PLUTO_MODO", "3r3t")
        kw = {}
    else:
        kw = dict(modo_pluto="3r3t")
    with pytest.raises(ValueError):
        _crear(**kw)


def test_configurar_apaga_las_escalas_dds_del_tx():
    s = types.SimpleNamespace(_set_iio_attr=lambda *a: None, dds_scales=[0.5] * 8)
    configurar(s, s, ParametrosQPSK(), ConfigRadio())
    assert not np.any(np.asarray(s.dds_scales, float))


def test_configurar_en_el_emulador_deja_dds_en_cero():
    p = ParametrosQPSK()
    tx, rx, _ = par()
    tx.dds_scales = [0.5] * 8
    configurar(tx, rx, p)
    assert not np.any(np.asarray(tx.dds_scales, float))


def test_rx_buffer_por_defecto_segun_modulacion():
    assert crear_par("emu", ParametrosManchester())[1].rx_buffer_size == 2**19
    assert crear_par("emu", ParametrosQPSK())[1].rx_buffer_size == 2**14
    assert crear_par("emu")[1].rx_buffer_size == 2**14


def test_manchester_por_defecto_2048_bits_y_la_trama_entra_en_el_buffer():
    p = ParametrosManchester()
    assert p.payload_bits == 2048
    assert ParametrosQPSK().bits_payload == 1024
    muestras_trama = p.bits_trama * p.muestras_bit
    buf = crear_par("emu", p)[1].rx_buffer_size
    assert buf == 2**19
    assert muestras_trama <= buf // 2     # una lectura siempre contiene una trama completa


def test_rx_buffer_explicito_manda():
    for p in (ParametrosManchester(), ParametrosQPSK()):
        assert crear_par("emu", p, rx_buffer=2**15)[1].rx_buffer_size == 2**15


def test_emu_devuelve_plutos_de_plutoemu_y_un_canal_con_el_piso_de_evm_en_la_banda_de_simbolos():
    p = ParametrosQPSK()
    tx, rx, canal = crear_par("emu", p, seed=1)
    assert isinstance(tx, Pluto) and isinstance(rx, Pluto) and tx.canal is canal
    assert canal.ancho_evm_hz == p.rs
    pm = ParametrosManchester()
    assert crear_par("emu", pm)[2].ancho_evm_hz == 2 * pm.rb


def test_modo_desconocido():
    with pytest.raises(ValueError):
        crear_par("sim")
