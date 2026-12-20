"""Modo "emu-medido": el canal calibrado con el Pluto+ real a 915 MHz, visto desde el enlace.

Los valores esperados son los del banco (piso de ruido con el TX apagado, Eb/N0 por potencia en un
barrido de ganancia, meseta de Eb/N0 por EVM). Las pruebas del modelo del canal en sí están en
los tests de ``plutoemu``.
"""

from __future__ import annotations

import numpy as np
import pytest
from plutoemu.perfiles import CALIBRACION

from cda.sdr import ConfigRadio, ParametrosManchester, ParametrosQPSK, crear_par, medir_ebn0, modem

P = ParametrosQPSK(fc=915e6)
FONDO2 = 2048.0**2


def _potencia(r) -> float:
    r = np.asarray(r, complex)
    return float(np.mean(np.abs(r - np.mean(r)) ** 2))


def _par(p=P, tx_db=-10.0, **kw):
    radio = ConfigRadio(ganancia_tx_db=tx_db, ganancia_rx_db=60.0)
    tx, rx, canal = crear_par("emu-medido", p, radio, seed=11, **kw)
    return tx, rx, canal, radio


def _trama(p=P):
    trama, _ = modem(p)
    bits = np.random.default_rng(7).integers(0, 2, p.bits_payload).astype(np.uint8)
    return trama.construir(bits) * 2.0**14


def _ebn0_evm(tx, rx, p=P, n=8):
    _, receptor = modem(p)
    tx.tx(_trama(p))
    rx.rx()
    v = [t.ebn0_db for t in (receptor.recibir(rx.rx()) for _ in range(n)) if t is not None]
    assert len(v) >= n // 2
    return float(np.median(v))


def test_emu_medido_usa_el_perfil_calibrado():
    _, _, canal, _ = _par()
    assert canal.hardware.evm_tx_db is None        # el ruido del TX lo pone ruido_tx_rel_db
    assert canal.perdida_db == CALIBRACION["qpsk"]["perdida_db"]
    assert canal.ruido_tx_rel_db == CALIBRACION["qpsk"]["ruido_tx_rel_db"]
    assert _par(ParametrosManchester(fc=915e6))[2].perdida_db == CALIBRACION["manchester"]["perdida_db"]


def test_ruido_con_tx_apagado_es_el_medido():
    tx, rx, _, _ = _par()
    tx.tx_destroy_buffer()
    p = np.mean([_potencia(rx.rx()) for _ in range(30)])
    assert 10 * np.log10(p / FONDO2) == pytest.approx(-40.3, abs=0.5)


def test_oscilador_compartido_cfo_residual_casi_cero():
    tx, rx, canal, _ = _par()
    tx.tx(_trama())
    assert abs(canal.cfo) < 1.0                    # Hz; con el Canal por defecto son ≈ 915 Hz
    _, receptor = modem(P)
    rx.rx()
    cfo = [t.cfo for t in (receptor.recibir(rx.rx()) for _ in range(8)) if t is not None]
    assert abs(np.median(cfo)) < 30.0              # ruido del estimador del receptor (σ ≈ 10 Hz)
    tx0, _, canal0 = crear_par("emu", P, ConfigRadio(), seed=1)
    tx0.tx(_trama())
    assert abs(canal0.cfo) > 500.0


def test_ebn0_por_evm_satura_en_el_valor_del_banco():
    """Meseta QPSK del banco: 17,5 a 19,5 dB. De TX −20 a −10 no mejora."""
    e = {g: _ebn0_evm(*_par(tx_db=g)[:2]) for g in (-40.0, -20.0, -10.0)}
    assert e[-40.0] < 12.0                         # limitado por ruido térmico
    assert 16.0 < e[-20.0] < 20.0 and 16.0 < e[-10.0] < 20.0
    assert abs(e[-10.0] - e[-20.0]) < 1.5


def test_ebn0_por_potencia_sigue_al_banco():
    """Banco, QPSK: TX −20 → 29,0 dB, TX −15 → 33,5 dB (por potencia)."""
    for g, real in ((-20.0, 29.0), (-15.0, 33.5)):
        tx, rx, canal, radio = _par(tx_db=g)
        assert medir_ebn0(tx, rx, P, radio, canal.hardware)["ebn0_db"] == pytest.approx(real, abs=2.0)


def test_manchester_meseta_de_evm():
    """Meseta Manchester del banco: ≈ 35 dB con TX de −35 a −15."""
    pm = ParametrosManchester(fc=915e6, payload_bits=1024)
    assert _ebn0_evm(*_par(pm, tx_db=-20.0)[:2], p=pm, n=3) == pytest.approx(35.0, abs=3.0)
