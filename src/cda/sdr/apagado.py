"""Apagado seguro del TX, también ante SIGTERM.

`docker stop` manda SIGTERM y la acción por defecto de Python mata el proceso sin correr los
`finally`: el Pluto seguiría con el buffer cíclico, la ganancia y el LO encendidos.
"""

from __future__ import annotations

import signal
import threading
from contextlib import contextmanager

from plutoemu import Hardware


def _salir(signum, frame):
    raise SystemExit(128 + signum)


@contextmanager
def sigterm_como_salida():
    """Mientras está activo, SIGTERM levanta SystemExit (corren los `finally`). No-op fuera del hilo principal."""
    if threading.current_thread() is not threading.main_thread():
        yield
        return
    previo = signal.signal(signal.SIGTERM, _salir)
    try:
        yield
    finally:
        signal.signal(signal.SIGTERM, previo)


@contextmanager
def tx_seguro(sdr_tx, hw: Hardware | None = None):
    """Sección que transmite: SIGTERM = salida; al terminar destruye el buffer y, si salió
    por una excepción o señal, baja la ganancia del TX al mínimo del hardware."""
    with sigterm_como_salida():
        try:
            yield
        except BaseException:
            sdr_tx.tx_hardwaregain_chan0 = (hw or Hardware()).rango_ganancia_tx[0]
            raise
        finally:
            sdr_tx.tx_destroy_buffer()
