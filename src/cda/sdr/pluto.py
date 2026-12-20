"""Construcción y configuración de los Pluto+, reales o emulados.

Pasar del emulador al hardware es cambiar solo cómo se construyen los objetos ``sdr``: el resto
del código usa el mismo subconjunto de la API de ``adi.Pluto``. ``p`` (parámetros del módem) se
queda en ``cda.sdr``; al emulador solo le llegan parámetros físicos (pérdida, ppm, hardware).

Hardware: un Pluto+ usado a la vez como TX y RX (misma URI en ``PLUTO_TX_URI`` y
``PLUTO_RX_URI``) o dos Pluto+ (una URI cada uno), por Ethernet o USB. Verificar cada uno con
``iio_info -u ip:<IP>`` antes de usar Python. Se usa un solo canal (TX1/RX1). El firmware puede
estar en 1R1T (``adi.Pluto``) o en 2R2T (clon Pluto+: ``adi.ad9361`` con TX1/RX1 habilitados);
``PLUTO_MODO`` o ``modo_pluto=`` eligen ``auto`` (se detecta del firmware), ``1r1t`` o ``2r2t``.
El modo hardware necesita la biblioteca C libiio 0.26, que trae el contenedor de ``docker/``.
``crear_par(..., grabar=...)`` guarda el TX/RX crudo de cualquier ensayo y
``crear_par("replay", captura=...)`` lo reproduce sin equipo (``captura``).
"""

from __future__ import annotations

import os
import time
import warnings
from dataclasses import replace
from pathlib import Path

from plutoemu import Canal, Hardware, Pluto
from plutoemu.perfiles import canal_pluto_plus_915

from .captura import Reproductor, iniciar_grabacion
from .modem import tasa_simbolos
from .parametros import FS_MAX, FS_MIN_ABSOLUTA, FS_MIN_SIN_FIR, ParametrosManchester, ParametrosQPSK
from .radio import ConfigRadio

PLUTO_URI_DEFECTO = "ip:192.168.2.1"
PLUTO_TX_URI = os.environ.get("PLUTO_TX_URI", PLUTO_URI_DEFECTO)
PLUTO_RX_URI = os.environ.get("PLUTO_RX_URI", PLUTO_TX_URI)
CARPETA_CAPTURAS = Path("salidas/sdr/capturas")
MODOS = ("emu", "emu-medido", "hw", "replay")
MODOS_PLUTO = ("auto", "1r1t", "2r2t")
# Canales de cf-ad9361-lpc (RX) según el firmware. Se cuenta el RX y no el DDS del TX porque la
# FPGA del clon siempre expone 2 canales TX (12 en el DDS) aunque el firmware sea 1r1t.
CANALES_RX = {2: "1r1t", 4: "2r2t"}


def _detectar_modo(iio, uri: str) -> str:
    """1R1T o 2R2T según la cantidad de canales del dispositivo RX (cf-ad9361-lpc)."""
    dev = iio.Context(uri).find_device("cf-ad9361-lpc")
    n = len(dev.channels) if dev is not None else None
    if n not in CANALES_RX:
        raise RuntimeError(f"No se pudo detectar el modo de {uri}: cf-ad9361-lpc "
                           f"tiene {n} canales (esperado 2 o 4). Forzar con PLUTO_MODO.")
    return CANALES_RX[n]


def _construir_pluto(adi, uri: str, modo: str, hw: Hardware):
    if modo == "auto":
        import iio
        modo = _detectar_modo(iio, uri)
    # pyadi-iio arma rx/tx con mixins elegidos en tiempo de ejecución según la versión de libiio;
    # el análisis estático no los resuelve y las marca como clases abstractas.
    if modo == "1r1t":
        return adi.Pluto(uri)  # pyright: ignore[reportAbstractUsage]
    # 2R2T: adi.Pluto no ve los canales 2R2T y no transmite ni recibe nada
    sdr = adi.ad9361(uri)  # pyright: ignore[reportAbstractUsage]
    sdr.rx_enabled_channels = [0]
    sdr.tx_enabled_channels = [0]
    sdr.tx_hardwaregain_chan1 = hw.rango_ganancia_tx[0]   # TX2 sin usar, que no radie
    return sdr


def verificar_fs(fs: float) -> None:
    """Frecuencia de muestreo realizable por el AD9363."""
    if not FS_MIN_ABSOLUTA <= fs <= FS_MAX:
        raise ValueError(f"fs = {fs/1e3:.1f} kSps fuera del rango del AD9363 "
                         f"[{FS_MIN_ABSOLUTA/1e3:.3f} kSps, {FS_MAX/1e6:.2f} MSps]")
    if fs < FS_MIN_SIN_FIR:
        warnings.warn(f"fs = {fs/1e6:.3f} MSps < 2.083 MSps: requiere cargar el FIR de decimación",
                      stacklevel=3)


def configurar(sdr_tx, sdr_rx, p, radio: ConfigRadio | None = None, *,
               hw: Hardware | None = None, rx_buffer: int = 2**14) -> None:
    """Muestreo, LOs, anchos de banda, ganancias y buffers del par, con las ganancias de ``radio``."""
    radio, hw = radio or ConfigRadio(), hw or Hardware()
    verificar_fs(p.fs)
    for g, (lo, hi), nombre in [(radio.ganancia_tx_db, hw.rango_ganancia_tx, "TX"),
                                (radio.ganancia_rx_db, hw.rango_ganancia_rx, "RX")]:
        if not lo <= g <= hi:
            raise ValueError(f"ganancia {nombre} {g} dB fuera de [{lo}, {hi}]")
    for s in (sdr_tx, sdr_rx):
        s.sample_rate = int(p.fs)
        s.tx_lo = int(p.fc)
        s.rx_lo = int(p.fc - getattr(p, "f_if", 0))   # baja FI en el enlace Manchester
        s.rx_rf_bandwidth = s.tx_rf_bandwidth = int(p.fs)
    sdr_tx.tx_hardwaregain_chan0 = radio.ganancia_tx_db
    sdr_tx.tx_cyclic_buffer = True
    # Un tono DDS que quedó de otra sesión sale por TX1 cuando no hay buffer; raw = 0 no lo
    # apaga en el clon, hay que dejar las escalas en 0 (dds_scales escribe altvoltage*/scale).
    sdr_tx.dds_scales = [0] * 8
    sdr_rx.gain_control_mode_chan0 = radio.agc
    if radio.agc == "manual":
        sdr_rx.rx_hardwaregain_chan0 = radio.ganancia_rx_db
    sdr_rx.rx_buffer_size = rx_buffer
    if sdr_tx is not sdr_rx:   # con un solo Pluto, su TX es el que transmite
        sdr_rx.tx_hardwaregain_chan0 = hw.rango_ganancia_tx[0]   # que el TX del equipo RX no meta nada
    # El clon Pluto+ (2R2T) reporta A_BALANCED pero no enruta la entrada RX hasta que se escribe
    # el puerto. pyadi-iio no tiene una propiedad pública para el puerto del RX.
    sdr_rx._set_iio_attr("voltage0", "rf_port_select", False, "A_BALANCED")


def _canal_emulado(modo: str, p, hw: Hardware | None, kw_canal: dict) -> Canal:
    if modo == "emu":
        # El piso de EVM del TX se define en la banda de los símbolos que ve el filtro adaptado
        kw_canal.setdefault("ancho_evm_hz", tasa_simbolos(p))
        return Canal(hardware=hw or Hardware(), **kw_canal)
    modem = "manchester" if isinstance(p, ParametrosManchester) else "qpsk"
    if hw is not None:   # el perfil medido reemplaza el piso de EVM por ruido_tx_rel_db
        kw_canal.setdefault("hardware", replace(hw, evm_tx_db=None))
    return canal_pluto_plus_915(modem, p.fs, p.fc, **kw_canal)


def crear_par(modo: str = "emu", p=None, radio: ConfigRadio | None = None, *,
              hw: Hardware | None = None, rx_buffer: int | None = None,
              uri_tx: str | None = None, uri_rx: str | None = None, grabar=None,
              captura=None, verificar_tx: bool = False, modo_pluto: str | None = None,
              **kw_canal):
    """Devuelve (sdr_tx, sdr_rx, canal), ya configurados. En 'hw' y 'replay', canal es None.

    modo='emu': dos ``plutoemu.Pluto`` sobre un ``plutoemu.Canal(**kw_canal)`` (perdida_db,
        ppm_tx, ppm_rx, seed, imperfecciones). El RX empieza con el puerto sin enrutar, como el
        clon Pluto+, así que la señal llega solo si ``configurar`` escribe el puerto.
    modo='emu-medido': igual, con el canal calibrado con el Pluto+ real a 915 MHz
        (``plutoemu.perfiles.canal_pluto_plus_915``); kw_canal pisa los valores medidos.
    modo='hw': ``adi.Pluto``/``adi.ad9361`` en ``uri_tx``/``uri_rx`` (por defecto
        ``PLUTO_TX_URI``/``PLUTO_RX_URI``). Con la misma URI devuelve un solo objeto.
    modo='replay': ``captura`` es una carpeta grabada; rx() devuelve lo grabado en orden (con
        ``verificar_tx``, tx() se compara con el TX grabado). No toca hardware.
    grabar (emu, emu-medido, hw): guarda TX y RX crudos más la configuración. Un ``Path`` es la
        carpeta exacta; un ``str`` es un nombre y la carpeta queda en
        ``salidas/sdr/capturas/<fecha>_<nombre>``.
    rx_buffer: por defecto, con ``ParametrosManchester``, la menor potencia de 2 que es ≥ 2× la
        trama (170 880 muestras con 2048 bits → 2**19), así una lectura siempre trae una trama
        completa; con ``ParametrosQPSK``, 2**14.
    modo_pluto (solo hw): "auto" | "1r1t" | "2r2t"; por defecto ``PLUTO_MODO`` o "auto".
    """
    if modo == "replay":
        if captura is None:
            raise TypeError("modo replay necesita captura=<carpeta>")
        r = Reproductor(captura, verificar_tx)
        return r, r, None
    if modo not in MODOS:
        raise ValueError(f"modo debe ser uno de {MODOS}, no {modo!r}")
    p = p or ParametrosQPSK()
    if rx_buffer is None:
        if isinstance(p, ParametrosManchester):
            rx_buffer = 1 << (2 * p.bits_trama * p.muestras_bit - 1).bit_length()
        else:
            rx_buffer = 2**14
    carpeta = None
    if grabar is not None:
        carpeta = grabar if isinstance(grabar, Path) else \
            CARPETA_CAPTURAS / f"{time.strftime('%Y%m%d_%H%M%S')}_{grabar}"
    radio = radio or ConfigRadio()

    if modo in ("emu", "emu-medido"):
        canal = _canal_emulado(modo, p, hw, dict(kw_canal))
        sdr_tx = Pluto("emu:tx", canal, puerto_rx_sin_enrutar=True)
        sdr_rx = Pluto("emu:rx", canal, puerto_rx_sin_enrutar=True)
        configurar(sdr_tx, sdr_rx, p, radio, hw=canal.hardware, rx_buffer=rx_buffer)
        if carpeta:
            sdr_tx, sdr_rx = iniciar_grabacion(carpeta, modo, sdr_tx, sdr_rx, p, radio,
                                               canal.hardware, kw_canal)
        return sdr_tx, sdr_rx, canal

    if kw_canal:
        raise TypeError(f"parámetros de canal emulado en modo hw: {sorted(kw_canal)}")
    hw = hw or Hardware()
    modo_pluto = (modo_pluto or os.environ.get("PLUTO_MODO", "auto")).lower()
    if modo_pluto not in MODOS_PLUTO:
        raise ValueError(f"modo_pluto debe ser uno de {MODOS_PLUTO}, no {modo_pluto!r}")
    try:
        import adi
    except ImportError as e:  # pragma: no cover - depende del entorno
        raise ImportError("Falta pyadi-iio: instalar el extra `hw` (`uv sync --extra hw`)") from e
    except OSError as e:      # pragma: no cover - el binding no encuentra libiio
        raise OSError("Falta la biblioteca C libiio 0.26: correr el modo hardware dentro "
                      "del contenedor, `docker/sdr.sh uv run ...`") from e
    # Sin uri_rx: la del entorno, salvo que se haya dado uri_tx (entonces, un solo Pluto)
    uri_rx = uri_rx or (PLUTO_RX_URI if uri_tx is None else uri_tx)
    uri_tx = uri_tx or PLUTO_TX_URI
    sdr_tx = _construir_pluto(adi, uri_tx, modo_pluto, hw)
    sdr_rx = sdr_tx if uri_rx == uri_tx else _construir_pluto(adi, uri_rx, modo_pluto, hw)
    configurar(sdr_tx, sdr_rx, p, radio, hw=hw, rx_buffer=rx_buffer)
    if carpeta:
        sdr_tx, sdr_rx = iniciar_grabacion(carpeta, modo, sdr_tx, sdr_rx, p, radio, hw)
    return sdr_tx, sdr_rx, None


def descartar_buffers(sdr_rx, n: int = 3) -> None:
    """Datos viejos y transitorios después de configurar o de cambiar el TX."""
    for _ in range(n):
        sdr_rx.rx()
