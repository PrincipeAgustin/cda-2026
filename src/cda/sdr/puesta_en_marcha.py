"""Herramientas de puesta en marcha del banco (ver docs/sdr/checklist-banco.md).

1. Antenas TX(A) y RX(B) una al lado de la otra, a distancia d (a medir), con la ganancia
   de TX mínima. Pérdida desconocida y probablemente < 40 dB: riesgo de saturar el ADC.
2. Niveles: max(|I|,|Q|) en RX entre ~25 y 50 % de 2^11.
3. ppm con un tono CW: Δf − f0 = fc·(ε_tx − ε_rx). Esperable ≲ 1 ppm entre Pluto+.
   Medir a temperatura de trabajo (el TCXO deriva al calentarse) y cargar el valor
   en el ``plutoemu.Canal``.
4. Eb/N0 medida (``medir_ebn0``): potencia con el TX apagado (ruido) y encendido.
   Compararla con ``radio.presupuesto``; la diferencia calibra P_FS_TX y P_FS_RX0.
"""

from __future__ import annotations

import numpy as np

from plutoemu import Hardware

from .apagado import tx_seguro
from .modem import modem, muestra_activa
from .pluto import descartar_buffers
from .radio import ConfigRadio


def tono_cw(f0: float, n: int, fs: float, amplitud: float = 0.5) -> np.ndarray:
    """exp(j2π f0 n/fs). Con n·f0/fs entero el tono es continuo en el buffer cíclico."""
    return amplitud * np.exp(2j * np.pi * f0 * np.arange(n) / fs)


def estimar_frecuencia(r: np.ndarray, fs: float, zero_pad: int = 16) -> float:
    """Pico de la FFT con zero-padding e interpolación parabólica [Hz]."""
    r = np.asarray(r, complex)
    r = (r - np.mean(r)) * np.hanning(len(r))
    nfft = int(2 ** np.ceil(np.log2(len(r) * zero_pad)))
    X = np.abs(np.fft.fft(r, nfft))
    k = int(np.argmax(X))
    a, b, c = X[k - 1], X[k], X[(k + 1) % nfft]
    delta = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) else 0.0
    f = (k + delta) * fs / nfft
    return float(f - fs if f >= fs / 2 else f)


def niveles(r: np.ndarray, escala_rx: float = 2.0**11) -> dict:
    r = np.asarray(r)
    pico = float(max(np.max(np.abs(r.real)), np.max(np.abs(r.imag))))
    frac = pico / escala_rx
    estado = "satura" if frac > 0.95 else ("bajo" if frac < 0.25 else ("alto" if frac > 0.5 else "ok"))
    return dict(pico=pico, fraccion_fondo=frac, rms=float(np.sqrt(np.mean(np.abs(r) ** 2))), estado=estado)


def medir_ppm(sdr_tx, sdr_rx, p, f0: float = 50e3, n_tx: int = 2**12, n_medidas: int = 5,
              radio: ConfigRadio | None = None, hw: Hardware | None = None) -> dict:
    """Mide ε_tx − ε_rx [ppm] con un tono CW. Funciona igual con plutoemu.Pluto y adi.Pluto."""
    radio, hw = radio or ConfigRadio(), hw or Hardware()
    f0 = round(f0 * n_tx / p.fs) * p.fs / n_tx          # tono continuo en el buffer cíclico
    f_if = getattr(p, "f_if", 0.0)
    with tx_seguro(sdr_tx, hw):
        sdr_tx.tx_destroy_buffer()
        sdr_tx.tx(tono_cw(f0, n_tx, p.fs, amplitud=1.0) * radio.amplitud_tx(hw) / np.sqrt(2))
        descartar_buffers(sdr_rx)
        medidas, lv = [], None
        for _ in range(n_medidas):
            r = sdr_rx.rx()
            lv = niveles(r, hw.fondo_escala_rx)
            medidas.append(estimar_frecuencia(r, p.fs) - f0 - f_if)
        sdr_tx.tx_destroy_buffer()
    df = float(np.median(medidas))
    return dict(f0_hz=f0, cfo_hz=df, cfo_desvio_hz=float(np.std(medidas)),
                ppm_diferencia=df / p.fc * 1e6, niveles=lv,
                dentro_especificacion_pluto_plus=abs(df / p.fc * 1e6) <= 1.0)


def medir_ebn0(sdr_tx, sdr_rx, p, radio: ConfigRadio | None = None, hw: Hardware | None = None,
               n_buffers: int = 5) -> dict:
    """Eb/N0 medida con el TX apagado (ruido) y transmitiendo tramas.

    Eb/N0 = (P_on − P_off)/P_off · fs/Rb, con P_on corregida por la fracción activa de
    la trama (la QPSK tiene un GAP de ceros). Para Manchester es la Eb/N0 total
    (portadora incluida, convención del Lab 3). No ve el piso de EVM del TX, que no
    está con el TX apagado: para eso, la EVM del receptor (TramaRecibida.ebn0_db).
    """
    radio, hw = radio or ConfigRadio(), hw or Hardware()
    trama, _ = modem(p)

    def potencia() -> float:
        descartar_buffers(sdr_rx)
        ps = []
        for _ in range(n_buffers):
            r = np.asarray(sdr_rx.rx(), complex)
            ps.append(np.mean(np.abs(r - np.mean(r)) ** 2))
        return float(np.mean(ps))

    with tx_seguro(sdr_tx, hw):
        sdr_tx.tx_destroy_buffer()
        p_off = potencia()
        bits = np.random.default_rng(0).integers(0, 2, p.bits_payload).astype(np.uint8)
        x = trama.construir(bits)
        sdr_tx.tx(x * radio.amplitud_tx(hw))
        p_on = potencia()
        sdr_tx.tx_destroy_buffer()
    actividad = np.mean(np.abs(x) ** 2) / np.mean(np.abs(muestra_activa(p, x)) ** 2)
    s = max(p_on - p_off, 1e-30) / actividad
    return dict(potencia_ruido=p_off, potencia_total=p_on, snr_muestra_db=10 * np.log10(s / p_off),
                ebn0_db=float(10 * np.log10(s / p_off * p.fs / p.rb)),
                ruido_dbfs=float(10 * np.log10(p_off / hw.fondo_escala_rx**2)))
