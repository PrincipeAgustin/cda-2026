"""Grabación cruda de TX/RX y replay: lo grabado se puede volver a procesar sin el equipo."""

import json
import sys
import types

import numpy as np
import pytest

from cda.sdr import ConfigRadio, Hardware, ParametrosQPSK, cargar_captura, cargar_config, crear_par, ensayo_ber

P = ParametrosQPSK()
RADIO = ConfigRadio(ganancia_tx_db=-20.0, ganancia_rx_db=30.0)
BUF = 2**14


def _grabar(carpeta, n_tramas=4):
    tx, rx, canal = crear_par("emu", P, RADIO, perdida_db=40, seed=5, rx_buffer=BUF, grabar=carpeta)
    r = ensayo_ber(tx, rx, P, n_tramas=n_tramas, canal=canal, radio=RADIO)
    return r, canal


def test_grabar_none_devuelve_los_objetos_de_siempre():
    tx, rx, _ = crear_par("emu", P, RADIO, perdida_db=40, seed=5)
    assert type(tx).__name__ == "Pluto" and type(rx).__name__ == "Pluto"


def test_grabar_escribe_config_y_eventos_en_orden(tmp_path):
    carpeta = tmp_path / "cap"
    _grabar(carpeta)
    cfg = json.loads((carpeta / "config.json").read_text())
    assert cfg["modo"] == "emu" and cfg["estado"]["rx"]["sample_rate"] == int(P.fs)
    assert cfg["estado"]["rx"]["rf_port_select"] == "A_BALANCED"
    assert cfg["canal"]["perdida_db"] == 40
    eventos = cargar_captura(carpeta)
    # ensayo_ber: 1 tx, 3 rx descartados + 4 rx medidos
    assert [e["kind"] for e in eventos] == ["tx"] + ["rx"] * 7
    assert all(e["muestras"].dtype.kind == "c" for e in eventos)


def test_replay_da_los_mismos_buffers_y_los_mismos_bits(tmp_path):
    carpeta = tmp_path / "cap"
    r, _ = _grabar(carpeta)
    rx_grabados = [e["muestras"] for e in cargar_captura(carpeta) if e["kind"] == "rx"]

    p, radio, hw = cargar_config(carpeta)
    assert p == P and radio == RADIO and hw == Hardware()
    tx, rx, canal = crear_par("replay", p, radio, captura=carpeta)
    assert canal is None
    r2 = ensayo_ber(tx, rx, p, n_tramas=4, radio=radio)
    for k in ("tramas", "detectadas", "errores", "bits", "ber", "ebn0_evm_db"):
        assert r2[k] == r[k]
    tx2, rx2, _ = crear_par("replay", p, radio, captura=carpeta)
    for esperado in rx_grabados:
        np.testing.assert_array_equal(rx2.rx(), esperado)


def test_replay_agotado_falla_con_error_claro(tmp_path):
    carpeta = tmp_path / "cap"
    _grabar(carpeta, n_tramas=1)
    _, rx, _ = crear_par("replay", captura=carpeta)
    for _ in range(4):
        rx.rx()
    with pytest.raises(RuntimeError, match="agotad"):
        rx.rx()


def test_replay_verifica_tx_si_se_pide(tmp_path):
    carpeta = tmp_path / "cap"
    _grabar(carpeta, n_tramas=1)
    tx, _, _ = crear_par("replay", captura=carpeta, verificar_tx=True)
    tx.tx_destroy_buffer()
    with pytest.raises(ValueError, match="TX"):
        tx.tx(np.zeros(10, complex))


def test_replay_acepta_atributos_y_no_pisa_la_carpeta(tmp_path):
    carpeta = tmp_path / "cap"
    _grabar(carpeta, n_tramas=1)
    _, rx, _ = crear_par("replay", captura=carpeta)
    assert rx.sample_rate == int(P.fs)
    rx.rx_hardwaregain_chan0 = 10
    with pytest.raises(FileExistsError):
        _grabar(carpeta, n_tramas=1)


def test_un_solo_pluto_devuelve_un_solo_grabador(tmp_path, monkeypatch):
    class FakePluto(types.SimpleNamespace):
        def __init__(self, uri):
            super().__init__(uri=uri, sample_rate=0)
            self.recibidos = []

        def _set_iio_attr(self, *a):
            pass

        def _get_iio_attr_str(self, *a):
            return "A_BALANCED"

        def tx(self, d):
            self.recibidos.append(d)

        def rx(self):
            return np.ones(4, np.complex64)

    monkeypatch.setitem(sys.modules, "adi", types.SimpleNamespace(Pluto=FakePluto))
    monkeypatch.setitem(sys.modules, "iio", types.SimpleNamespace(Context=lambda uri: types.SimpleNamespace(
        find_device=lambda n: types.SimpleNamespace(channels=[None] * 2))))   # firmware 1R1T
    carpeta = tmp_path / "cap"
    tx, rx, _ = crear_par("hw", P, RADIO, uri_tx="ip:1.2.3.4", uri_rx="ip:1.2.3.4", grabar=carpeta)
    assert tx is rx
    tx.tx(np.arange(3) * (1 + 1j))
    rx.rx()
    assert tx.sample_rate == int(P.fs)                # reenvía atributos al equipo
    assert tx.recibidos and len(cargar_captura(carpeta)) == 2
    assert json.loads((carpeta / "config.json").read_text())["un_solo_pluto"] is True
