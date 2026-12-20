"""SIGTERM apaga el TX: `docker stop` debe correr los `finally` y dejar el Pluto sin irradiar."""

import os
import signal
import threading

import numpy as np
import pytest

from cda.sdr import (ConfigRadio, Enlace, Hardware, ParametrosQPSK, crear_par, ensayo_ber, medir_ebn0, medir_ppm,
                     sigterm_como_salida)

P = ParametrosQPSK()
RADIO = ConfigRadio(ganancia_tx_db=-20.0, ganancia_rx_db=30.0)
GMIN = Hardware().rango_ganancia_tx[0]


def _par_con_sigterm():
    """Par emulado cuyo rx() se manda SIGTERM a sí mismo la primera vez que se lo lee."""
    tx, rx, canal = crear_par("emu", P, RADIO, perdida_db=40, seed=5, rx_buffer=2**14)
    rx_original = rx.rx
    estado = {"n": 0}

    def rx_con_sigterm():
        estado["n"] += 1
        if estado["n"] == 2:          # la 1ª lectura es el descarte previo a medir
            os.kill(os.getpid(), signal.SIGTERM)
        return rx_original()

    rx.rx = rx_con_sigterm
    return tx, rx, canal


def _llamadas():
    return {
        "ensayo_ber": lambda tx, rx: ensayo_ber(tx, rx, P, n_tramas=5, radio=RADIO),
        "medir_ppm": lambda tx, rx: medir_ppm(tx, rx, P, radio=RADIO),
        "medir_ebn0": lambda tx, rx: medir_ebn0(tx, rx, P, radio=RADIO),
        "enlace": lambda tx, rx: Enlace(tx, rx, P, RADIO).enviar(np.zeros(64, np.uint8)),
    }


@pytest.mark.parametrize("nombre", ["ensayo_ber", "medir_ppm", "medir_ebn0", "enlace"])
def test_sigterm_durante_transmision_apaga_el_tx(nombre):
    previo = signal.getsignal(signal.SIGTERM)
    tx, rx, canal = _par_con_sigterm()
    with pytest.raises(SystemExit):
        _llamadas()[nombre](tx, rx)
    assert canal.tx_cuentas is None                 # buffer cíclico destruido
    assert tx.tx_hardwaregain_chan0 == GMIN        # y ganancia al mínimo
    assert signal.getsignal(signal.SIGTERM) is previo


def test_handler_restaurado_y_sigterm_sale_con_systemexit():
    previo = signal.getsignal(signal.SIGTERM)
    with pytest.raises(SystemExit):
        with sigterm_como_salida():
            assert signal.getsignal(signal.SIGTERM) is not previo
            os.kill(os.getpid(), signal.SIGTERM)
    assert signal.getsignal(signal.SIGTERM) is previo


def test_fuera_del_hilo_principal_no_hace_nada():
    previo = signal.getsignal(signal.SIGTERM)
    vistos = []

    def correr():
        with sigterm_como_salida():
            vistos.append(signal.getsignal(signal.SIGTERM))

    t = threading.Thread(target=correr)
    t.start()
    t.join()
    assert vistos == [previo] and signal.getsignal(signal.SIGTERM) is previo
