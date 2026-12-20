"""Enlace forward sobre los Plutos: texto Manchester con portadora residual.

Señal (modelo de los Labs 2 y 3, ``cda.modulacion.manchester.transmitir``):

    s[n] = cos β + j sin β · x[n],   x[n] = Σ_m c_m (L h)[n − mL]

con c_m las mitades Manchester (bit 1 → +1, −1), h un RRC de suma unitaria y la
portadora residual en I. El receptor del Lab 3 conocía fase y temporización; acá
se estiman.

Trama (estilo CCSDS Proximity-1):

    | idle 0x352EF853 × 2 (64 bits) | ASM 0xFAF320 (24 bits) | payload (2048 bits) |

La portadora es continua: las tramas del lote se conforman con convolución
circular para que el buffer cíclico del Pluto no tenga saltos en la unión.

Receptor:
 1. Quitar DC y bajar la FI (rx_lo = fc − f_if: la portadora llega en f_if + CFO,
    lejos del DC que borran la resta de media y el tracking del AD936x).
 2. CFO grueso: pico de la línea de portadora en la FFT (Manchester tiene un nulo
    espectral en el centro, así que la línea sobresale). Rango ±busqueda_cfo.
 3. Portadora: promedio móvil centrado de r (Manchester tiene media nula por bit,
    queda la portadora) → fasor c[n]; z = r·c*/|c| deja los datos en Q con fase
    absoluta (sin ambigüedad: la portadora es la referencia).
 4. Timing y trama: correlación normalizada de Q con la forma de onda conocida del
    preámbulo (88 bits). Un pico > umbral marca el inicio de la trama.
 5. Filtro acoplado al pulso de bit p_b = p(t) − p(t − Tb/2) (Lab 3), muestreo en
    D + 2L·k y decisión por signo de Q (Lab 3, ``cda.recepcion.ReceptorManchester``).
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math

import numpy as np
from scipy.signal import fftconvolve

from ..modulacion import codificar_manchester, filtro_bordes
from .parametros import ParametrosManchester


@dataclass
class TramaManchester:
    p: ParametrosManchester = field(default_factory=ParametrosManchester)

    def __post_init__(self) -> None:
        p = self.p
        self.h = filtro_bordes(p.alpha, p.span, p.L)
        self.pulso = p.L * self.h                                   # pulso de una mitad
        # Pulso de bit (Lab 3): p(t) − p(t − Tb/2)
        self.pulso_bit = np.r_[self.pulso, np.zeros(p.L)] - np.r_[np.zeros(p.L), self.pulso]
        self.beta = math.radians(p.beta_deg)
        self.preambulo = p.bits_preambulo
        self.plantilla = self._conformar_lineal(self.preambulo)
        # Plantilla filtrada con el pulso de mitad: la correlación se hace dentro de la
        # banda de datos (±(1+α)·Rb), no en todo el ancho de fs, donde casi todo es ruido.
        self.plantilla_filtrada = np.convolve(self.plantilla, self.pulso[::-1])
        self.largo = p.bits_trama * p.muestras_bit

    def _conformar_lineal(self, bits: np.ndarray) -> np.ndarray:
        c = codificar_manchester(bits).astype(float)
        u = np.zeros(len(c) * self.p.L)
        u[:: self.p.L] = c
        return np.convolve(u, self.pulso)

    def bits_trama(self, payload: np.ndarray) -> np.ndarray:
        payload = np.asarray(payload, np.uint8)
        if payload.size != self.p.bits_payload:
            raise ValueError(f"el payload debe tener {self.p.bits_payload} bits, tiene {payload.size}")
        return np.r_[self.preambulo, payload]

    def construir_lote(self, payloads: list[np.ndarray]) -> np.ndarray:
        """IQ periódica de varias tramas (pico ≤ 1 por componente)."""
        bits = np.concatenate([self.bits_trama(b) for b in payloads])
        c = codificar_manchester(bits).astype(float)
        u = np.zeros(len(c) * self.p.L)
        u[:: self.p.L] = c
        n = len(u)
        x = np.real(np.fft.ifft(np.fft.fft(u) * np.fft.fft(self.pulso, n)))   # circular
        s = math.cos(self.beta) + 1j * math.sin(self.beta) * x                 # w = Σh = 1
        return s / np.max(np.abs(np.r_[s.real, s.imag]))

    def construir(self, payload: np.ndarray) -> np.ndarray:
        return self.construir_lote([payload])


@dataclass
class TramaManchesterRecibida:
    bits: np.ndarray
    blandos: np.ndarray            # Q del payload normalizada (±1 ideal)
    inicio: int                    # muestra de inicio de la trama en el buffer
    rho: float                     # correlación normalizada con el preámbulo
    cfo_grueso: float
    cfo_fino: float
    amplitud_portadora: float

    @property
    def cfo(self) -> float:
        return self.cfo_grueso + self.cfo_fino

    @property
    def evm(self) -> float:
        return float(np.sqrt(np.mean((self.blandos - np.sign(self.blandos)) ** 2)))

    @property
    def snr_db(self) -> float:
        """SNR de las decisiones blandas (±1): 2·Eb_datos/N0."""
        return float(-20 * np.log10(max(self.evm, 1e-9)))

    beta: float = math.radians(60.0)

    @property
    def ebn0_db(self) -> float:
        """Eb/N0 total (portadora incluida, convención del Lab 3) = SNR − 3 dB − 10·log(sin²β)."""
        return self.snr_db - 10 * math.log10(2) - 10 * math.log10(math.sin(self.beta) ** 2)


def estimar_portadora(r: np.ndarray, fs: float, busqueda: float, zero_pad: int = 4) -> float:
    """Frecuencia de la línea más fuerte dentro de ±busqueda [Hz] (FFT + parábola)."""
    nfft = int(2 ** np.ceil(np.log2(len(r) * zero_pad)))
    X = np.abs(np.fft.fft(r * np.hanning(len(r)), nfft))
    f = np.fft.fftfreq(nfft, 1 / fs)
    idx = np.flatnonzero(np.abs(f) <= busqueda)
    k = idx[np.argmax(X[idx])]
    a, b, c = X[k - 1], X[k], X[(k + 1) % nfft]
    den = a - 2 * b + c
    delta = 0.5 * (a - c) / den if den else 0.0
    return float(f[k] + delta * fs / nfft)


def _suma_movil(x: np.ndarray, n: int) -> np.ndarray:
    """Σ x[k..k+n) para cada k (modo 'valid')."""
    c = np.concatenate([[0], np.cumsum(x)])
    return c[n:] - c[:-n]


def _media_movil_centrada(x: np.ndarray, n: int) -> np.ndarray:
    """Equivale a np.convolve(x, ones(n)/n, 'same') en O(len(x)) (ventanas truncadas en los bordes)."""
    c = np.concatenate([[0], np.cumsum(x)])
    i = np.arange(len(x))
    lo = np.clip(i - n // 2, 0, len(x))
    hi = np.clip(i - n // 2 + n, 0, len(x))
    return (c[hi] - c[lo]) / n


@dataclass
class ReceptorManchester:
    p: ParametrosManchester = field(default_factory=ParametrosManchester)

    def __post_init__(self) -> None:
        self.trama = TramaManchester(self.p)
        self.ep = float(np.sum(self.trama.pulso_bit ** 2))
        self.D = len(self.trama.pulso_bit) - 1

    def recibir_todas(self, r: np.ndarray, umbral: float | None = None) -> list[TramaManchesterRecibida]:
        p, t = self.p, self.trama
        thr = p.umbral if umbral is None else umbral
        r = np.asarray(r, complex)
        n = np.arange(len(r))
        r = (r - np.mean(r)) * np.exp(-2j * np.pi * p.f_if * n / p.fs)              # 1.
        f1 = estimar_portadora(r, p.fs, p.busqueda_cfo)                              # 2.
        r = r * np.exp(-2j * np.pi * f1 * n / p.fs)
        nw = p.ventana_portadora_bits * p.muestras_bit                               # 3.
        c = _media_movil_centrada(r, nw)
        f2 = float(np.angle(np.vdot(c[:-p.muestras_bit], c[p.muestras_bit:]))
                   * p.fs / (2 * np.pi * p.muestras_bit))
        ac = float(np.median(np.abs(c[nw:-nw]))) if len(c) > 3 * nw else float(np.median(np.abs(c)))
        z = r * np.conj(c) / (np.abs(c) + 1e-12)
        q = z.imag
        qf = fftconvolve(q, t.pulso[::-1])                                          # 4.
        m = len(t.plantilla_filtrada)
        corr = fftconvolve(qf, t.plantilla_filtrada[::-1], "valid")
        energia = _suma_movil(qf ** 2, m)
        rho = corr / (np.linalg.norm(t.plantilla_filtrada) * np.sqrt(energia) + 1e-12)
        y = fftconvolve(q, t.pulso_bit[::-1])                                        # 5.
        escala = ac * math.tan(t.beta) * self.ep
        n_pre = len(t.preambulo)
        ultimo = len(y) - 1
        out = []
        cand = np.flatnonzero(rho > thr)
        while cand.size:
            k0 = cand[0]
            grupo = cand[cand < k0 + t.largo // 2]
            k = int(grupo[np.argmax(rho[grupo])])
            cand = cand[cand >= k0 + t.largo // 2]
            idx = k + (n_pre + np.arange(p.bits_payload)) * p.muestras_bit + self.D
            if idx[-1] > ultimo - p.muestras_bit:
                continue
            blandos = y[idx] / escala
            out.append(TramaManchesterRecibida(
                bits=(blandos > 0).astype(np.uint8), blandos=blandos, inicio=k,
                rho=float(rho[k]), cfo_grueso=f1, cfo_fino=f2, amplitud_portadora=ac, beta=t.beta))
        return out

    def recibir(self, r: np.ndarray, umbral: float | None = None) -> TramaManchesterRecibida | None:
        trs = self.recibir_todas(r, umbral)
        return trs[0] if trs else None

