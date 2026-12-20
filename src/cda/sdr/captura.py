"""Grabación cruda de TX/RX y replay offline del receptor.

``Grabador`` envuelve un objeto sdr (real o emulado), reenvía todo y guarda, en orden de
llamada, cada ``tx(data)`` y cada resultado de ``rx()``. ``Reproductor`` hace de sdr con
lo grabado: ``rx()`` devuelve los buffers en orden, así se vuelve a correr el receptor
sin el equipo (con otros parámetros de receptor si se quiere).

Formato de la carpeta de captura (pensado para que un proceso cortado no pierda lo ya capturado):

    config.json            configuración y estado del equipo (legible)
    eventos.jsonl          un renglón por evento, en orden: i, kind (tx|rx), t, archivo, n
    eventos/NNNNNN_<kind>.npy   las muestras complejas de ese evento

Cada evento se guarda en su archivo y recién después se agrega su renglón al índice,
que se abre y cierra en cada evento: el costo por evento es constante y el índice nunca
apunta a un archivo incompleto.
"""

from __future__ import annotations

import json
import subprocess
import time
from dataclasses import asdict
from pathlib import Path

import numpy as np

from plutoemu import Hardware

from . import parametros as _parametros
from .radio import ConfigRadio

_ATRIBUTOS = ("sample_rate", "tx_lo", "rx_lo", "rx_rf_bandwidth", "tx_rf_bandwidth",
              "tx_hardwaregain_chan0", "rx_hardwaregain_chan0", "gain_control_mode_chan0",
              "rx_buffer_size", "tx_cyclic_buffer", "uri")
_PUERTO_RX = ("voltage0", "rf_port_select", False)


def _json(o):
    if isinstance(o, np.ndarray):
        return o.tolist()
    if isinstance(o, np.generic):
        return o.item()
    if isinstance(o, complex):
        return {"re": o.real, "im": o.imag}
    return str(o)


class _Escritor:
    """Carpeta de captura compartida por los grabadores de un par."""

    def __init__(self, carpeta: Path):
        carpeta.mkdir(parents=True)          # FileExistsError si ya existe: no se pisa una captura
        (carpeta / "eventos").mkdir()
        self.carpeta, self.n = carpeta, 0

    def evento(self, kind: str, muestras) -> None:
        m = np.asarray(muestras)
        archivo = f"eventos/{self.n:06d}_{kind}.npy"
        np.save(self.carpeta / archivo, m)
        linea = json.dumps(dict(i=self.n, kind=kind, t=time.time(), archivo=archivo, n=int(m.size)))
        with open(self.carpeta / "eventos.jsonl", "a") as f:
            f.write(linea + "\n")
        self.n += 1


class Grabador:
    """Reenvía todo al sdr y registra cada tx(data) y cada resultado de rx()."""

    def __init__(self, sdr, escritor: _Escritor):
        object.__setattr__(self, "_sdr", sdr)
        object.__setattr__(self, "_escritor", escritor)

    def __getattr__(self, nombre):
        return getattr(self._sdr, nombre)

    def __setattr__(self, nombre, valor):
        setattr(self._sdr, nombre, valor)

    def tx(self, data):
        self._escritor.evento("tx", data)
        return self._sdr.tx(data)

    def rx(self):
        y = self._sdr.rx()
        self._escritor.evento("rx", y)
        return y


def _estado(sdr) -> dict:
    est = {"clase": type(sdr).__name__}   # adi.Pluto (1R1T) o ad9361 (2R2T)
    for a in _ATRIBUTOS:
        try:
            est[a] = getattr(sdr, a)
        except Exception:
            pass
    try:
        est["rf_port_select"] = sdr._get_iio_attr_str(*_PUERTO_RX)
    except Exception:
        pass
    try:   # hardware: modelo y firmware (atributos del contexto iio)
        est["contexto"] = dict(sdr.ctx.attrs)
    except Exception:
        pass
    return est


def _git_commit() -> str | None:
    try:
        r = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True,
                           text=True, timeout=5, cwd=Path(__file__).parent)
        return r.stdout.strip() or None
    except Exception:
        return None


def iniciar_grabacion(carpeta: Path, modo: str, sdr_tx, sdr_rx, p, radio: ConfigRadio,
                      hw: Hardware, kw_link: dict | None = None):
    """Escribe config.json (con el estado ya configurado) y devuelve (grab_tx, grab_rx)."""
    esc = _Escritor(carpeta)
    uno = sdr_tx is sdr_rx
    cfg = dict(modo=modo, fecha=time.strftime("%Y-%m-%d %H:%M:%S"), git_commit=_git_commit(),
               un_solo_pluto=uno, tipo_p=type(p).__name__, p=asdict(p), radio=asdict(radio),
               hw=asdict(hw), estado=dict(tx=_estado(sdr_tx), rx=_estado(sdr_rx)))
    if kw_link is not None:
        cfg["canal"] = kw_link
    (carpeta / "config.json").write_text(json.dumps(cfg, indent=2, default=_json, ensure_ascii=False))
    g_tx = Grabador(sdr_tx, esc)
    return g_tx, (g_tx if uno else Grabador(sdr_rx, esc))


# ---------------------------------------------------------------- lectura y replay
def cargar_config(carpeta) -> tuple:
    """(p, radio, hw) reconstruidos desde config.json, para volver a correr el receptor."""
    cfg = json.loads((Path(carpeta) / "config.json").read_text())
    p = dict(cfg["p"])
    p.pop("extra", None)
    p = getattr(_parametros, cfg["tipo_p"])(**p)
    hw = {k: tuple(v) if isinstance(v, list) else v for k, v in cfg["hw"].items()}
    return p, ConfigRadio(**cfg["radio"]), Hardware(**hw)


def cargar_captura(carpeta) -> list[dict]:
    """Eventos en orden: dicts con i, kind, t y muestras (complejas)."""
    carpeta = Path(carpeta)
    eventos = []
    for linea in (carpeta / "eventos.jsonl").read_text().splitlines():
        e = json.loads(linea)
        e["muestras"] = np.load(carpeta / e["archivo"])
        eventos.append(e)
    return eventos


class Reproductor:
    """sdr que devuelve lo grabado: mismo subconjunto de la API que ``plutoemu.Pluto``."""

    def __init__(self, carpeta, verificar_tx: bool = False):
        carpeta = Path(carpeta)
        est = json.loads((carpeta / "config.json").read_text())["estado"]
        for k, v in {**est["rx"], **{k: v for k, v in est["tx"].items() if k.startswith("tx_")}}.items():
            setattr(self, k, v)
        self._eventos = cargar_captura(carpeta)
        self._rx = [e["muestras"] for e in self._eventos if e["kind"] == "rx"]
        self._tx = [e["muestras"] for e in self._eventos if e["kind"] == "tx"]
        self._verificar_tx, self._i_rx, self._i_tx = verificar_tx, 0, 0

    def _set_iio_attr(self, *a) -> None:
        pass

    def _get_iio_attr_str(self, *a) -> str:
        return getattr(self, "rf_port_select", "A_BALANCED")

    def tx_destroy_buffer(self) -> None:
        pass

    def tx(self, iq) -> None:
        if self._verificar_tx:
            if self._i_tx >= len(self._tx):
                raise ValueError("tx() de más: la captura no tiene más eventos TX")
            esperado, self._i_tx = self._tx[self._i_tx], self._i_tx + 1
            if not np.array_equal(np.asarray(iq), esperado):
                raise ValueError(f"el TX #{self._i_tx - 1} no coincide con el grabado")

    def rx(self) -> np.ndarray:
        if self._i_rx >= len(self._rx):
            raise RuntimeError(f"captura agotada: solo tiene {len(self._rx)} buffers RX")
        y, self._i_rx = self._rx[self._i_rx], self._i_rx + 1
        return y.copy()
