"""Emulador del PlutoSDR (ADALM-Pluto / Pluto+) en unidades físicas.

``Pluto`` imita el subconjunto de ``adi.Pluto`` que usa una cadena DSP; cambiar a hardware es
cambiar ``plutoemu.Pluto(...)`` por ``adi.Pluto("ip:192.168.2.1")``. La SNR no es un
parámetro: sale de la potencia del TX, la pérdida del ``Canal``, la figura de ruido y las
ganancias.
"""

from .canal import Canal
from .hardware import Hardware, perdida_espacio_libre
from .pluto import Pluto, par

__all__ = ["Canal", "Hardware", "Pluto", "par", "perdida_espacio_libre"]
__version__ = "0.1.0"
