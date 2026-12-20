"""Validación en el emulador antes de tocar hardware, con los parámetros de los labs.

    uv run cda-validar            # completo (unos minutos)
    uv run cda-validar --rapido   # menos tramas

La Eb/N0 no se elige: se fija la pérdida del canal (en el montaje por aire, la distancia entre antenas) y la Eb/N0
sale del presupuesto de enlace (``radio``). Para cada enlace:

 1. Presupuesto con la referencia (pérdida 40 dB) y pérdida máxima con Eb/N0 ≥ 10 dB + 3 dB.
 2. Eb/N0 del presupuesto frente a la medida (TX apagado/encendido) y la de la EVM.
 3. Barrido de CFO/SRO: Pluto+ (±0.5 ppm) y robustez (±25 ppm), a la fc del lab y a 2.44 GHz.
 4. BER contra la teoría: QPSK Q(√(2·Eb/N0)); Manchester Q(√(2 sin²β·Eb/N0)) (Lab 3).
 5. Falsas alarmas con el TX apagado.
 6. Requisito: texto por el enlace forward con Eb/N0 = 10 dB, sin errores.

Escribe salidas/sdr/validacion.json y salidas/sdr/validacion.md.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

from ..recepcion import pb_teorica, q
from .enlace import ensayo_ber, falsas_alarmas
from .parametros import EBN0_MIN_DB, ParametrosManchester, ParametrosQPSK
from .pluto import crear_par
from .puesta_en_marcha import medir_ebn0
from .radio import ConfigRadio, elegir_ganancias, perdida_para_ebn0, presupuesto

RADIO_MAX = ConfigRadio(ganancia_tx_db=0, ganancia_rx_db=71)
MARGEN_DB = 3.0


def _teoria(p, eb):
    if isinstance(p, ParametrosManchester):
        return pb_teorica(eb, p.beta_deg)
    return q(math.sqrt(2 * 10 ** (eb / 10)))


def _enlace(nombre, p, buf, n, rng, ebn0s, puntos_cfo) -> dict:
    out: dict = {"nombre": nombre, "fs": p.fs, "rb": p.rb, "fc": p.fc}
    # 1. presupuesto
    radio, pres, avisos = elegir_ganancias(p, 40)
    out["banco"] = dict(pres, avisos=avisos)
    out["perdida_maxima_db"] = perdida_para_ebn0(p, EBN0_MIN_DB + MARGEN_DB, RADIO_MAX)
    # 2. predicho frente a medido
    comp = []
    for perdida in (40, 80, out["perdida_maxima_db"]):
        radio, pres, _ = elegir_ganancias(p, perdida)
        tx, rx, canal = crear_par("emu", p, radio, perdida_db=perdida, seed=11, rx_buffer=buf)
        m = medir_ebn0(tx, rx, p, radio, n_buffers=3)
        r = ensayo_ber(tx, rx, p, n_tramas=5, canal=canal, radio=radio)
        comp.append(dict(perdida_db=perdida, ebn0_presupuesto_db=pres["ebn0_db"],
                         ebn0_ruido_db=pres["ebn0_ruido_db"], ebn0_medida_db=m["ebn0_db"],
                         ebn0_evm_db=r["ebn0_evm_db"], pico_adc_dbfs=pres["pico_adc_dbfs"]))
    out["presupuesto_vs_medida"] = comp
    # 3. CFO/SRO
    filas = []
    for escenario, lim in (("Pluto+ ±0.5 ppm", 0.5), ("robustez ±25 ppm", 25)):
        for fc in (p.fc, 2.44e9):
            pf = p.con(fc=fc)
            for perdida in puntos_cfo(pf):
                radio, pres, _ = elegir_ganancias(pf, perdida)
                det = err = bits = tramas = 0
                cfo = []
                for i in range(max(1, n(40) // 5)):
                    ppm = tuple(rng.uniform(-lim, lim, 2))
                    tx, rx, canal = crear_par("emu", pf, radio, perdida_db=perdida, ppm_tx=ppm[0],
                                             ppm_rx=ppm[1], seed=100 + i, rx_buffer=buf)
                    r = ensayo_ber(tx, rx, pf, n_tramas=5, canal=canal, radio=radio)
                    tramas += 5; det += r["detectadas"]; err += r["errores"]; bits += r["bits"]
                    if r["error_cfo_max_hz"] is not None:
                        cfo.append(r["error_cfo_max_hz"])
                filas.append(dict(escenario=escenario, fc_hz=fc, perdida_db=perdida, ebn0_db=pres["ebn0_db"],
                                  tramas=tramas, detectadas=det, ber=err / bits if bits else None,
                                  error_cfo_max_hz=max(cfo) if cfo else None))
    out["cfo_sro"] = filas
    # 4. curva BER (pérdida ajustada para cada Eb/N0)
    curva = []
    for eb in ebn0s:
        perdida = perdida_para_ebn0(p, eb, RADIO_MAX)
        tx, rx, canal = crear_par("emu", p, RADIO_MAX, perdida_db=perdida, seed=300 + int(10 * eb), rx_buffer=buf)
        r = ensayo_ber(tx, rx, p, n_tramas=n(60), canal=canal, radio=RADIO_MAX)
        curva.append(dict(ebn0_db=eb, perdida_db=perdida, ber=r["ber"], bits=r["bits"], detectadas=r["detectadas"],
                          tramas=r["tramas"], ber_teorica=_teoria(p, eb)))
    out["curva"] = curva
    # 5. falsas alarmas
    radio, _, _ = elegir_ganancias(p, 60)
    tx, rx, _ = crear_par("emu", p, radio, perdida_db=60, seed=98, rx_buffer=buf)
    out["falsas_alarmas"] = falsas_alarmas(rx, p, n_buffers=n(200), sdr_tx=tx)
    return out


def _md(e) -> list[str]:
    b = e["banco"]
    md = [f"## {e['nombre']}", "",
          f"fs = {e['fs']/1e6:.3f} MSps, Rb = {e['rb']/1e3:.0f} kbit/s, fc = {e['fc']/1e6:.1f} MHz.", "",
          f"Referencia (pérdida 40 dB): G_tx {b['ganancia_tx_db']:.1f} dB, G_rx {b['ganancia_rx_db']:.1f} dB, "
          f"P_rx {b['p_rx_dbm']:.1f} dBm, pico ADC {b['pico_adc_dbfs']:.1f} dBFS, Eb/N0 {b['ebn0_db']:.1f} dB "
          f"(térmica/cuantización {b['ebn0_ruido_db']:.1f} dB, piso EVM TX {b['ebn0_piso_evm_db']:.1f} dB).", "",
          f"Pérdida máxima con Eb/N0 ≥ {EBN0_MIN_DB + MARGEN_DB:.0f} dB (10 dB + 3 dB de margen), "
          f"ganancias al máximo: **{e['perdida_maxima_db']:.1f} dB**.", "",
          "| Pérdida | Pico ADC | Eb/N0 presupuesto | Eb/N0 medida (ruido) | Eb/N0 por EVM del RX |",
          "|---|---|---|---|---|"]
    for c in e["presupuesto_vs_medida"]:
        evm = "—" if c["ebn0_evm_db"] is None else f"{c['ebn0_evm_db']:.1f} dB"
        md.append(f"| {c['perdida_db']:.1f} dB | {c['pico_adc_dbfs']:.1f} dBFS | {c['ebn0_presupuesto_db']:.1f} dB "
                  f"(ruido {c['ebn0_ruido_db']:.1f}) | {c['ebn0_medida_db']:.1f} dB | {evm} |")
    md += ["", "| Escenario | fc | Pérdida | Eb/N0 | Tramas | Detectadas | BER | Error máx. CFO |",
           "|---|---|---|---|---|---|---|---|"]
    for r in e["cfo_sro"]:
        ber = "—" if r["ber"] is None else f"{r['ber']:.1e}"
        cfo = "—" if r["error_cfo_max_hz"] is None else f"{r['error_cfo_max_hz']:.1f} Hz"
        md.append(f"| {r['escenario']} | {r['fc_hz']/1e6:.1f} MHz | {r['perdida_db']:.1f} dB | {r['ebn0_db']:.1f} dB | "
                  f"{r['tramas']} | {100*r['detectadas']/r['tramas']:.0f} % | {ber} | {cfo} |")
    md += ["", "| Eb/N0 | Pérdida | Tramas detectadas | BER medida | BER teórica |", "|---|---|---|---|---|"]
    for c in e["curva"]:
        ber = "—" if c["ber"] is None or c["ber"] != c["ber"] else f"{c['ber']:.2e}"
        md.append(f"| {c['ebn0_db']:.1f} dB | {c['perdida_db']:.1f} dB | {c['detectadas']}/{c['tramas']} | {ber} | {c['ber_teorica']:.2e} |")
    fa = e["falsas_alarmas"]
    md += ["", f"Falsas alarmas con el TX apagado: {fa['falsas_alarmas']} en {fa['buffers']} buffers.", ""]
    return md


def validar(argv=None) -> dict:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--rapido", action="store_true")
    ap.add_argument("--salida", default="salidas/sdr")
    a = ap.parse_args(argv)
    f = 0.2 if a.rapido else 1.0
    n = lambda k: max(5, int(k * f))  # noqa: E731
    rng = np.random.default_rng(2026)

    def cfo_puntos(pf):
        return (60.0, perdida_para_ebn0(pf, EBN0_MIN_DB, RADIO_MAX))

    out = {
        "retorno": _enlace("Retorno: audio, QPSK (Lab 2/3)", ParametrosQPSK(), 2**14, n, rng,
                           (2, 4, 6, 8, 10, 12), cfo_puntos),
        "forward": _enlace("Forward: texto, Manchester con portadora residual (Lab 2/3)",
                           ParametrosManchester(), 2**19, n, rng, (1, 3, 5, 7, 9, 10), cfo_puntos),
    }
    # 6. requisito de los labs
    pm = ParametrosManchester()
    perdida = perdida_para_ebn0(pm, EBN0_MIN_DB, RADIO_MAX)
    tx, rx, canal = crear_par("emu", pm, RADIO_MAX, perdida_db=perdida, seed=77, rx_buffer=2**19)
    r = ensayo_ber(tx, rx, pm, n_tramas=n(100), canal=canal, radio=RADIO_MAX)
    out["requisito_texto"] = dict(r, ebn0_db=EBN0_MIN_DB, perdida_db=perdida,
                                  ebn0_presupuesto_db=presupuesto(pm, perdida, RADIO_MAX)["ebn0_db"])

    salida = Path(a.salida)
    salida.mkdir(parents=True, exist_ok=True)
    (salida / "validacion.json").write_text(json.dumps(out, indent=2, default=float), encoding="utf-8")
    rq = out["requisito_texto"]
    md = ["# Validación del enlace en el emulador (parámetros de los labs)", "",
          "La Eb/N0 resulta del presupuesto de enlace (pérdida del canal, ganancias, NF, ADC), no se elige.", ""]
    md += _md(out["retorno"]) + _md(out["forward"])
    md += ["## Requisito: texto con Eb/N0 = 10 dB", "",
           f"Pérdida {rq['perdida_db']:.1f} dB, ganancias al máximo: {rq['detectadas']}/{rq['tramas']} tramas, "
           f"{rq['errores']} errores en {rq['bits']} bits (BER {rq['ber']:.1e}; teórica "
           f"{pb_teorica(EBN0_MIN_DB, pm.beta_deg):.1e})."]
    (salida / "validacion.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md))
    return out


def main(argv=None) -> None:
    validar(argv)


if __name__ == "__main__":
    main()
