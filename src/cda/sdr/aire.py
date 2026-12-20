"""Ensayos por aire (o en el emulador) con un solo Pluto+ como TX y RX.

    cda-aire ebn0 [--ganancias -30 -20 -10]       # Eb/N0 medida frente al presupuesto
    cda-aire recuperar --fuente texto|audio       # bits del Lab 1 por el enlace y de vuelta

``ebn0``: para cada módem y ganancia de TX mide la Eb/N0 por potencia (``medir_ebn0``) y por EVM
(``ensayo_ber``), y resuelve la pérdida equivalente L_eq con la que el presupuesto da la Eb/N0
medida. Si L_eq es constante entre ganancias, el modelo está calibrado y ese valor es la
combinación P_FS_TX − L + G_ant medida (por aire no se separan).

``recuperar``: manda los bits que entrega el Lab 1 (``cda.fuente.bits_texto`` o ``bits_audio``,
ya aleatorizados) por el enlace (texto: Manchester; audio: QPSK) y reconstruye el texto o el
audio. Para el audio separa el error del enlace (contra los bits enviados) del de cuantización
(contra el audio a 16 kHz antes de cuantizar).

En modo ``emu`` el canal tiene una pérdida fija (``PERDIDA_EMU_DB``); ``emu-medido`` usa el
canal calibrado con el banco. En ``hw`` hay que correr dentro del contenedor (``docker/sdr.sh``)
y el TX queda siempre en la ganancia mínima al terminar. Todo se escribe en ``salidas/sdr/``.
"""

from __future__ import annotations

import argparse
import json
import time
from contextlib import contextmanager
from pathlib import Path

import numpy as np
from plutoemu import Hardware

from .. import fuente
from .apagado import sigterm_como_salida
from .enlace import Enlace, ensayo_ber
from .parametros import ParametrosManchester, ParametrosQPSK
from .pluto import CARPETA_CAPTURAS, PLUTO_TX_URI, crear_par
from .puesta_en_marcha import medir_ebn0
from .radio import ConfigRadio, presupuesto

PERDIDA_EMU_DB = 65.0        # con TX −10 y RX 60 deja el ADC sin saturar y una Eb/N0 de decenas de dB
RX_BUFFER_AUDIO = 2**15
TX_MINIMO_DB = Hardware().rango_ganancia_tx[0]
SALIDA = Path("salidas/sdr")


def snr_db(ref: np.ndarray, rec: np.ndarray) -> float:
    return fuente.fidelidad(ref, rec)["sqnr_db"]


# ---------------------------------------------------------------- pérdida equivalente
def perdida_equivalente(p, ebn0_db: float, radio: ConfigRadio, hw: Hardware | None = None) -> float:
    """Pérdida L [dB] con la que el presupuesto da esa Eb/N0 *de ruido* (``ebn0_ruido_db``).

    Se compara con la medida por potencia, que no ve el piso de EVM del TX. Esa Eb/N0 es
    P_rx − N0 − Rb y P_rx = P_tx − L, así que baja 1 dB por cada dB de pérdida: forma cerrada.
    """
    return presupuesto(p, 0.0, radio, hw)["ebn0_ruido_db"] - ebn0_db


# ---------------------------------------------------------------- hardware / emulador
@contextmanager
def _par(a, p, radio: ConfigRadio, nombre: str, rx_buffer=None):
    """(sdr_tx, sdr_rx, canal, carpeta_captura). En hw deja el TX al mínimo al salir."""
    hw = a.modo == "hw"
    carpeta = CARPETA_CAPTURAS / f"{a.fecha}_{nombre}" if a.grabar else None
    if hw:
        tx, rx, canal = crear_par("hw", p, radio, uri_tx=a.uri, uri_rx=a.uri, grabar=carpeta,
                                  rx_buffer=rx_buffer)
    else:
        kw = {"perdida_db": PERDIDA_EMU_DB} if a.modo == "emu" else {}
        tx, rx, canal = crear_par(a.modo, p, radio, seed=1, rx_buffer=rx_buffer, grabar=carpeta, **kw)
    try:
        yield tx, rx, canal, carpeta
    finally:
        if hw:
            tx.tx_hardwaregain_chan0 = TX_MINIMO_DB
            tx.tx_destroy_buffer()


# ---------------------------------------------------------------- ebn0
def _ebn0_modem(a, nombre: str, p) -> dict:
    filas = []
    with _par(a, p, ConfigRadio(a.ganancias[0], a.ganancia_rx), f"ebn0_{nombre}") as (tx, rx, canal, cap):
        for g in a.ganancias:
            radio = ConfigRadio(g, a.ganancia_rx)
            tx.tx_hardwaregain_chan0 = g
            m = medir_ebn0(tx, rx, p, radio, n_buffers=3)
            r = ensayo_ber(tx, rx, p, n_tramas=20, canal=canal, radio=radio)
            filas.append(dict(ganancia_tx_db=g, ebn0_potencia_db=m["ebn0_db"], ebn0_evm_db=r["ebn0_evm_db"],
                              detectadas=r["detectadas"], tramas=r["tramas"], ber=r["ber"],
                              ruido_dbfs=m["ruido_dbfs"],
                              perdida_equivalente_db=perdida_equivalente(p, m["ebn0_db"], radio)))
    leq = [f["perdida_equivalente_db"] for f in filas]
    mediana = float(np.median(leq))
    for f in filas:
        f["ebn0_presupuesto_en_mediana_db"] = presupuesto(
            p, mediana, ConfigRadio(f["ganancia_tx_db"], a.ganancia_rx))["ebn0_ruido_db"]
    return dict(modem=nombre, filas=filas, perdida_equivalente_mediana_db=mediana,
                dispersion_db=float(max(leq) - min(leq)), captura=cap.name if cap else None)


def _md_ebn0(out: dict) -> str:
    md = [f"# Eb/N0 medida frente al presupuesto ({out['modo']}, {out['fecha']})", "",
          f"fc = {out['fc']/1e6:.1f} MHz, ganancia RX {out['ganancia_rx_db']} dB. L_eq es la pérdida con la que "
          "`presupuesto` da la Eb/N0 por potencia medida.", ""]
    for m in out["modems"]:
        md += [f"## {m['modem']}", "",
               "| G_tx | Eb/N0 potencia | Eb/N0 EVM | Detección | BER | L_eq | Presupuesto en L_eq mediana |",
               "|---|---|---|---|---|---|---|"]
        for f in m["filas"]:
            evm = "—" if f["ebn0_evm_db"] is None else f"{f['ebn0_evm_db']:.1f} dB"
            md.append(f"| {f['ganancia_tx_db']:g} dB | {f['ebn0_potencia_db']:.1f} dB | {evm} | "
                      f"{f['detectadas']}/{f['tramas']} | {f['ber']:.1e} | {f['perdida_equivalente_db']:.1f} dB | "
                      f"{f['ebn0_presupuesto_en_mediana_db']:.1f} dB |")
        md += ["", f"L_eq mediana **{m['perdida_equivalente_mediana_db']:.1f} dB**, dispersión entre ganancias "
               f"{m['dispersion_db']:.1f} dB (constante = modelo calibrado; es P_FS_TX − L + G_ant medida)."]
        if m["captura"]:
            md.append(f"Captura: `{m['captura']}`.")
        md.append("")
    return "\n".join(md)


def cmd_ebn0(a) -> dict:
    out = dict(modo=a.modo, fecha=a.fecha, fc=a.fc, ganancia_rx_db=a.ganancia_rx,
               modems=[_ebn0_modem(a, n, p) for n, p in (("QPSK", ParametrosQPSK(fc=a.fc)),
                                                         ("Manchester", ParametrosManchester(fc=a.fc)))])
    salida = Path(a.salida)
    salida.mkdir(parents=True, exist_ok=True)
    (salida / f"ebn0_{a.fecha}.json").write_text(json.dumps(out, indent=2, default=float), encoding="utf-8")
    md = _md_ebn0(out)
    (salida / f"ebn0_{a.fecha}.md").write_text(md + "\n", encoding="utf-8")
    print(md)
    return out


# ---------------------------------------------------------------- recuperar
def cmd_recuperar(a) -> dict:
    audio = a.fuente == "audio"
    segundos = a.segundos if a.segundos > 0 else None
    if audio:
        bits = fuente.bits_audio(segundos)
        p, rx_buffer = ParametrosQPSK(fc=a.fc), a.rx_buffer or RX_BUFFER_AUDIO
    else:
        bits = fuente.bits_texto()
        p, rx_buffer = ParametrosManchester(fc=a.fc), a.rx_buffer
    carpeta = Path(a.salida) / f"{a.fecha}_{a.fuente}_{a.modo}"
    carpeta.mkdir(parents=True, exist_ok=True)
    radio = ConfigRadio(a.ganancia_tx, a.ganancia_rx)

    with _par(a, p, radio, f"recuperar_{a.fuente}", rx_buffer) as (tx, rx, _, cap):
        t0 = time.perf_counter()
        res = Enlace(tx, rx, p, radio).enviar(bits)
        dt = time.perf_counter() - t0
    resumen = dict(fuente=a.fuente, modo=a.modo, fecha=a.fecha, fc=a.fc, ganancia_tx_db=a.ganancia_tx,
                   ganancia_rx_db=a.ganancia_rx, rx_buffer=rx_buffer, bits_enviados=int(bits.size),
                   paquetes_recibidos=res.recibidos, paquetes_total=res.total, completo=res.completo,
                   lecturas=res.lecturas, crc_fallidos=res.crc_fallidos, segundos=dt,
                   bits_utiles_por_s=bits.size / dt if res.completo else res.recibidos / res.total * bits.size / dt,
                   ebn0_evm_db=float(np.median(res.ebn0_db)) if res.ebn0_db else None,
                   captura=cap.name if cap else None)

    rec = res.bits
    errores = int(np.count_nonzero(rec != bits)) if rec is not None else None
    resumen["errores"], resumen["ber"] = errores, (errores / bits.size if rec is not None else None)
    if audio:
        orig = fuente.bits_a_audio(bits)
        fuente.escribir_wav(carpeta / "audio_original.wav", orig, fuente.FS_AUDIO)
        if rec is not None:
            r = fuente.bits_a_audio(rec)
            fuente.escribir_wav(carpeta / "audio_recuperado.wav", r, fuente.FS_AUDIO)
            resumen["snr_enlace_db"] = snr_db(orig, r)
            resumen["snr_cuantizacion_db"] = snr_db(fuente.audio_del_rover(segundos), r)
    else:
        original = fuente.bits_a_texto(bits)
        (carpeta / "texto_original.txt").write_bytes(original)
        if rec is not None:
            recuperado = fuente.bits_a_texto(rec)
            (carpeta / "texto_recuperado.txt").write_bytes(recuperado)
            resumen["texto_igual"] = recuperado == original
    (carpeta / "resumen.json").write_text(json.dumps(resumen, indent=2, default=float), encoding="utf-8")
    print(json.dumps(resumen, indent=2, default=float))
    print(f"Archivos en {carpeta}")
    return resumen


# ---------------------------------------------------------------- CLI
def _parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    comun = argparse.ArgumentParser(add_help=False)
    comun.add_argument("--modo", choices=("emu", "emu-medido", "hw"), default="emu")
    comun.add_argument("--uri", default=PLUTO_TX_URI, help="un solo Pluto como TX y RX (o PLUTO_TX_URI)")
    comun.add_argument("--ganancia-rx", type=float, default=60.0)
    comun.add_argument("--fc", type=float, default=915e6)
    comun.add_argument("--salida", default=None, help="carpeta de salida (por defecto, dentro de salidas/sdr/)")
    comun.add_argument("--grabar", action=argparse.BooleanOptionalAction, default=None,
                       help="captura cruda de TX/RX (por defecto, sí en hw)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("ebn0", parents=[comun], help="Eb/N0 medida y pérdida equivalente")
    e.add_argument("--ganancias", type=float, nargs="+", default=[-30.0, -20.0, -10.0],
                   help="ganancias de TX [dB]")
    r = sub.add_parser("recuperar", parents=[comun], help="bits del Lab 1 por el enlace y de vuelta a texto/audio")
    r.add_argument("--fuente", choices=("texto", "audio"), required=True)
    r.add_argument("--ganancia-tx", type=float, default=-10.0)
    r.add_argument("--segundos", type=float, default=10.0, help="audio: primeros N s; 0 = todo")
    r.add_argument("--rx-buffer", type=int, default=None, help="por defecto 2**15 (audio) o el de crear_par")
    return ap


def main(argv=None) -> None:
    a = _parser().parse_args(argv)
    a.fecha = time.strftime("%Y%m%d_%H%M%S")
    a.salida = a.salida or str(SALIDA / ("aire" if a.cmd == "ebn0" else "recuperado"))
    if a.grabar is None:
        a.grabar = a.modo == "hw"
    cmd = cmd_ebn0 if a.cmd == "ebn0" else cmd_recuperar
    if a.modo == "hw":
        with sigterm_como_salida():
            cmd(a)
    else:
        cmd(a)


if __name__ == "__main__":
    main()
