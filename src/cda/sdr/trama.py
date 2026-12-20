"""Trama física con preámbulo para el enlace entre dos Plutos.

    | STF: reps × (periodo sym) | LTF: 2 × (H sym) | PAYLOAD QPSK | GAP de ceros |

- STF: patrón corto repetido, periódico cada D = periodo·sps muestras. Detección
  (Schmidl & Cox) y CFO grueso, rango ±fs/(2D).
- LTF: secuencia conocida de H símbolos repetida dos veces. Timing (correlación
  cruzada), CFO fino (fase entre mitades, rango ±fs/(2·H·sps)), fase y amplitud
  del canal: resuelve la ambigüedad de 4 fases de QPSK.
- GAP: ceros para que la métrica de detección caiga entre tramas del buffer cíclico.

Reutiliza el mapeo QPSK y el RRC de los labs (``cda.modulacion``).
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .parametros import ParametrosQPSK
from ..modulacion import mapear_qpsk
from ..modulacion import disenar_rrc


@dataclass
class Trama:
    p: ParametrosQPSK = field(default_factory=ParametrosQPSK)

    def __post_init__(self) -> None:
        p = self.p
        _, self.rrc = disenar_rrc(p.beta, p.span, p.sps)
        rng = np.random.default_rng(p.semilla_preambulo)
        self.stf_sym = np.tile(mapear_qpsk(rng.integers(0, 2, 2 * p.stf_periodo_sym)), p.stf_reps)
        self.ltf_mitad = mapear_qpsk(rng.integers(0, 2, 2 * p.ltf_mitad_sym))
        self.ltf_sym = np.tile(self.ltf_mitad, 2)
        self.ltf_onda = self.conformar(self.ltf_sym)
        self.ltf_mitad_onda = self.conformar(self.ltf_mitad)
        self.largo = len(self.construir(np.zeros(p.bits_payload, np.uint8)))

    # ---- utilidades
    def conformar(self, sym: np.ndarray) -> np.ndarray:
        """Sobremuestreo con ceros y RRC, con la cola completa del FIR."""
        up = np.zeros(len(sym) * self.p.sps, complex)
        up[:: self.p.sps] = sym
        return np.convolve(up, self.rrc)

    @property
    def stf_muestras(self) -> int:
        return len(self.stf_sym) * self.p.sps

    @property
    def n_sym_rx(self) -> int:
        """Símbolos que el receptor demodula a partir del LTF."""
        return len(self.ltf_sym) + self.p.payload_sym

    # ---- construcción
    def simbolos(self, bits_payload: np.ndarray) -> np.ndarray:
        bits = np.asarray(bits_payload, dtype=np.uint8)
        if bits.size != self.p.bits_payload:
            raise ValueError(f"el payload debe tener {self.p.bits_payload} bits, tiene {bits.size}")
        return np.concatenate([self.stf_sym, self.ltf_sym, mapear_qpsk(bits), np.zeros(self.p.gap_sym)])

    def construir(self, bits_payload: np.ndarray) -> np.ndarray:
        """Forma de onda de una trama con pico ≤ 1 por componente."""
        x = self.conformar(self.simbolos(bits_payload))
        return x / np.max(np.abs(np.r_[x.real, x.imag]))

    def construir_lote(self, payloads: list[np.ndarray]) -> np.ndarray:
        """Varias tramas seguidas para el buffer cíclico, con escala común (pico ≤ 1)."""
        x = np.concatenate([self.conformar(self.simbolos(b)) for b in payloads])
        return x / np.max(np.abs(np.r_[x.real, x.imag]))
