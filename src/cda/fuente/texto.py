"""Fuente de texto: archivos de configuración ``CLAVE=VALOR`` en ASCII.

Se validan los bytes tal como están (sin normalizar finales de línea ni codificación) porque son exactamente lo que se
transmite. El parche que envía el orbitador solo agrega claves: no puede redefinir una existente.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
import math
from pathlib import Path
import re

import numpy as np

_RENGLON = re.compile(rb"([A-Z][A-Z0-9_]*)=([A-Z]+|[0-9]+(?:\.[0-9]+)?)\n")


@dataclass(frozen=True)
class Configuracion:
    datos: bytes
    entradas: tuple[tuple[str, str], ...]

    @property
    def bits(self) -> np.ndarray:
        """Un byte por carácter, el bit más significativo primero."""
        return np.unpackbits(np.frombuffer(self.datos, dtype=np.uint8), bitorder="big")


def analizar_configuracion(datos: bytes) -> Configuracion:
    """Valida un archivo de renglones ``CLAVE=VALOR`` terminados en LF, sin claves repetidas."""
    if not datos:
        raise ValueError("la configuración no puede estar vacía")
    if b"\r" in datos or not datos.endswith(b"\n"):
        raise ValueError("cada renglón, incluido el último, debe terminar en LF (sin CR)")
    try:
        datos.decode("ascii")
    except UnicodeDecodeError as error:
        raise ValueError("la configuración debe ser ASCII") from error
    renglones = list(_RENGLON.finditer(datos))
    if b"".join(m.group(0) for m in renglones) != datos:
        raise ValueError("cada renglón debe tener la forma CLAVE=VALOR")
    entradas = tuple((m.group(1).decode(), m.group(2).decode()) for m in renglones)
    claves = [k for k, _ in entradas]
    if len(claves) != len(set(claves)):
        raise ValueError("las claves no pueden repetirse")
    return Configuracion(datos, entradas)


def leer_configuracion(ruta: str | Path) -> Configuracion:
    return analizar_configuracion(Path(ruta).read_bytes())


def aplicar_parche(original: Configuracion, parche: Configuracion) -> Configuracion:
    """Agrega las claves del parche al final; falla si alguna ya existe."""
    repetidas = {k for k, _ in original.entradas} & {k for k, _ in parche.entradas}
    if repetidas:
        raise ValueError(f"el parche redefine claves existentes: {', '.join(sorted(repetidas))}")
    return analizar_configuracion(original.datos + parche.datos)


def estadisticas(conf: Configuracion) -> dict:
    """Estadísticas de primer orden de los caracteres (sin tasa temporal: el texto se envía una vez)."""
    cuentas = Counter(conf.datos)
    n = len(conf.datos)
    h = -sum(c / n * math.log2(c / n) for c in cuentas.values())
    return dict(renglones=len(conf.entradas), caracteres=n, bits=8 * n, alfabeto=len(cuentas),
                entropia_bits_por_caracter=h, redundancia=1 - h / 8, bits_ideales=n * h,
                cuentas=dict(sorted(cuentas.items())))
