"""Elección de trama y receptor según el enlace."""

from __future__ import annotations

from .parametros import ParametrosManchester
from .manchester import ReceptorManchester, TramaManchester
from .receptor import Receptor
from .trama import Trama


def modem(p):
    """(trama, receptor): QPSK de retorno (ParametrosQPSK) o Manchester forward."""
    if isinstance(p, ParametrosManchester):
        return TramaManchester(p), ReceptorManchester(p)
    return Trama(p), Receptor(p)


def tasa_simbolos(p) -> float:
    """Tasa de los símbolos que ve el filtro adaptado: QPSK Rs, Manchester 2·Rb (mitades)."""
    return 2 * p.rb if isinstance(p, ParametrosManchester) else p.rs


def muestra_activa(p, x):
    """Parte de la forma de onda que lleva señal (la QPSK tiene un GAP de ceros)."""
    if isinstance(p, ParametrosManchester):
        return x
    return x[: (p.stf_sym + p.ltf_sym + p.payload_sym) * p.sps]
