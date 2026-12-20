"""Receptor de tramas: de un buffer de rx() a bits del payload.

Orden de los bloques (y por qué):
 1. Quitar DC: el DC offset del AD936x sesga la métrica de detección.
 2. Detección + CFO grueso sobre el STF (Schmidl & Cox: la métrica es insensible a la
    fase y tolera CFO, así que va antes de cualquier corrección).
 3. Corrección del CFO grueso en todo el buffer: la correlación con el LTF
    necesita un CFO residual chico.
 4. Timing: correlación cruzada con la forma de onda del LTF (≡ filtro adaptado +
    correlación). Resolución de 1 muestra.
 5. Filtro adaptado RRC y diezmado en los instantes óptimos (Lab 3:
    ``filtro_acoplado`` + ``seleccionar_observaciones``, ahora con el instante estimado).
 6. CFO fino con las dos mitades del LTF.
 7. Fase y amplitud del canal con el LTF: elimina la ambigüedad de QPSK.
 8. Costas sobre el payload: sigue el residuo de fase.
 9. Demapeo (regla de signos de los labs, equivalente a ML con priors iguales).
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .parametros import ParametrosQPSK
from ..recepcion import demapear_qpsk
from .costas import costas_qpsk
from .deteccion import cfo_grueso, metrica_schmidl_cox, plateaus
from .trama import Trama


@dataclass
class TramaRecibida:
    bits: np.ndarray                 # bits del payload
    payload: np.ndarray              # símbolos del payload tras Costas (normalizados)
    d: int                           # índice de detección (máximo de M en el plateau)
    p: int                           # inicio estimado del LTF en el buffer
    cfo_grueso: float
    cfo_fino: float
    h: complex                       # canal estimado con el LTF
    m_pico: float                    # valor de la métrica en d

    @property
    def cfo(self) -> float:
        return self.cfo_grueso + self.cfo_fino

    @property
    def evm(self) -> float:
        """EVM RMS del payload contra la decisión dura (sin conocer los bits)."""
        ref = (np.sign(self.payload.real) + 1j * np.sign(self.payload.imag)) / np.sqrt(2)
        return float(np.sqrt(np.mean(np.abs(self.payload - ref) ** 2)))

    @property
    def snr_db(self) -> float:
        """Es/N0 estimada desde la EVM (válida a SNR moderada/alta)."""
        return float(-20 * np.log10(max(self.evm, 1e-9)))

    @property
    def ebn0_db(self) -> float:
        """Eb/N0 = Es/N0 − 3 dB (QPSK, 2 bits por símbolo)."""
        return self.snr_db - 10 * np.log10(2)


def cfo_fino_cascada(z: np.ndarray, ref: np.ndarray, fs: float, sps: int,
                     retardos: tuple[int, ...] = (8, 32)) -> float:
    """CFO residual con el LTF conocido, en cascada de retardos crecientes.

    u_k = z_k·conj(ref_k) quita la modulación: u_k ≈ |h|·e^{j(φ + 2π f k T)}.
    Con retardo ℓ: f̂_ℓ = ∠Σ u_{k+ℓ}·u_k* / (2π ℓ T), rango ±1/(2ℓT), varianza ∝ 1/ℓ².
    Cada etapa usa la anterior para elegir el alias correcto: el rango sale del
    retardo corto y la precisión del largo. Con un solo retardo H (la forma original,
    fase entre mitades) un residuo del CFO grueso mayor a ±fs/(2·H·sps) — que a
    SNR baja ocurre en ~2 % de las tramas — da un alias y la trama se pierde entera.
    """
    u = np.asarray(z) * np.conj(ref)
    T = sps / fs
    f = 0.0
    for i, l in enumerate(retardos):
        fl = float(np.angle(np.vdot(u[:-l], u[l:])) / (2 * np.pi * l * T))
        if i:
            paso = 1 / (l * T)
            fl += paso * round((f - fl) / paso)
        f = fl
    return f


@dataclass
class Receptor:
    p: ParametrosQPSK = field(default_factory=ParametrosQPSK)
    costas_bn: float = 0.01
    usar_costas: bool = True
    retardos_fino: tuple[int, ...] = (8, 32)
    filtrar_deteccion: bool = True

    def __post_init__(self) -> None:
        lag = max(self.retardos_fino)
        if self.p.ltf_mitad_sym < lag:
            raise ValueError(
                f"ltf_mitad_sym={self.p.ltf_mitad_sym} es muy corto: el CFO fino usa retardos "
                f"de hasta {lag} símbolos y necesita al menos {lag} símbolos por mitad de LTF "
                f"(LTF de {2 * lag}); con menos, u[:-{lag}] queda vacío y el CFO fino da 0.0 sin avisar")
        self.trama = Trama(self.p)

    @property
    def _necesarias(self) -> int:
        t, p = self.trama, self.p
        return t.stf_muestras + len(t.ltf_onda) + t.n_sym_rx * p.sps + 2 * len(t.rrc)

    def detectar(self, r: np.ndarray, umbral: float | None = None):
        """Candidatos de trama completa: lista de (d, a, b), M y P, sobre r ya sin DC.

        La métrica se calcula a la salida del RRC (centrado, sin retardo): un filtro LTI
        conserva la periodicidad del STF y deja solo el ruido en la banda de la señal,
        (1+β)·Rs de fs. Con sps = 8 son ~7.7 dB menos de ruido; sin este filtro, a
        Eb/N0 = 10 dB se perdía el 20–40 % de las tramas.
        """
        p = self.p
        rf = np.convolve(r, self.trama.rrc, "same") if self.filtrar_deteccion else r
        M, P = metrica_schmidl_cox(rf, p.d, p.w_det)
        thr = p.umbral if umbral is None else umbral
        out = []
        for a, b in plateaus(M, thr, p.min_run):
            d = a + int(np.argmax(M[a:b]))
            if d + self._necesarias <= len(r):
                out.append((d, a, b))
        return out, M, P

    def _demodular(self, r: np.ndarray, det: tuple[int, int, int], M: np.ndarray,
                   P: np.ndarray) -> TramaRecibida:
        p, t = self.p, self.trama
        d, a, b = det
        # CFO grueso con P sumado sobre todo el plateau (no solo en d): usa todos los
        # productos del STF y baja la varianza; a SNR baja un residuo de ~3 kHz
        # arruinaba la correlación del LTF.
        f1 = cfo_grueso(np.sum(P[a:b]), p.fs, p.d)                             # 2.
        n = np.arange(len(r))
        r = r * np.exp(-2j * np.pi * f1 * n / p.fs)                           # 3.
        seg0 = max(d - t.stf_muestras, 0)                                      # 4.
        seg = r[seg0: d + 2 * t.stf_muestras + len(t.ltf_onda)]
        # Correlación con media LTF y combinación no coherente de las dos mitades:
        # tolera el doble de CFO residual que la correlación coherente con el LTF entero.
        c = np.abs(np.correlate(seg, t.ltf_mitad_onda, "valid"))
        m = p.ltf_mitad_sym * p.sps
        ini = seg0 + int(np.argmax(c[:-m] + c[m:]))
        L = len(t.rrc)                                                         # 5.
        n_sym = t.n_sym_rx
        y = np.convolve(r[ini: ini + n_sym * p.sps + 2 * L], t.rrc[::-1].conj())
        sym = y[L - 1:: p.sps][:n_sym]
        H = p.ltf_mitad_sym                                                    # 6.
        f2 = cfo_fino_cascada(sym[:2 * H], t.ltf_sym, p.fs, p.sps, self.retardos_fino)
        sym = sym * np.exp(-2j * np.pi * f2 * np.arange(n_sym) * p.sps / p.fs)
        h = complex(np.vdot(t.ltf_sym, sym[:2 * H]) / np.vdot(t.ltf_sym, t.ltf_sym))  # 7.
        sym = sym / h
        payload = sym[2 * H:]
        if self.usar_costas:                                                   # 8.
            payload = costas_qpsk(payload, bn=self.costas_bn)
        return TramaRecibida(bits=demapear_qpsk(payload), payload=payload, d=d, p=ini,  # 9.
                             cfo_grueso=f1, cfo_fino=f2, h=h, m_pico=float(M[d]))

    def recibir_todas(self, r: np.ndarray, umbral: float | None = None) -> list[TramaRecibida]:
        """Todas las tramas completas del buffer (un buffer puede traer varias)."""
        r = np.asarray(r, complex)
        r = r - np.mean(r)                                                     # 1.
        ds, M, P = self.detectar(r, umbral)
        return [self._demodular(r, det, M, P) for det in ds]

    def recibir(self, r: np.ndarray, umbral: float | None = None) -> TramaRecibida | None:
        """La primera trama completa del buffer, o None."""
        r = np.asarray(r, complex)
        r = r - np.mean(r)
        ds, M, P = self.detectar(r, umbral)
        return self._demodular(r, ds[0], M, P) if ds else None
