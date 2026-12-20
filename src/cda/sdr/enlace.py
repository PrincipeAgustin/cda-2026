"""Enlace extremo a extremo sobre dos Plutos (simulados o reales).

Cadena completa de los tres labs más la sincronización:

    fuente (Lab 1)         audio/texto -> cuantización ley μ -> aleatorizador CCSDS -> bits
    enlace (este módulo)   bits -> paquetes [header | datos | CRC-16] -> whitening por trama
    física (Lab 2 + sync)  retorno: QPSK Gray + RRC + preámbulo STF/LTF (``trama``)
                           forward: Manchester + portadora residual + idle/ASM (``manchester``)
                           -> buffer cíclico del Pluto TX
    canal                  ``plutoemu.Canal`` (pérdida, CFO/SRO, ruido, ADC) o aire entre antenas
    receptor (Lab 3 + sync) detección, CFO, timing, filtro acoplado, fase, Costas, demapeo
    enlace                 de-whitening -> CRC -> reordenar por número de secuencia
    fuente (Lab 1)         desaleatorizar -> índices -> ley μ inversa / bytes

Formato del payload de cada trama (bits_payload: 1024 por defecto en QPSK, 2048 en Manchester):

    | seq (16) | total (16) | n_bits (16) | datos (bits_payload − 64) | CRC-16 (16) |

El header hace falta porque el audio y el texto ocupan muchas tramas y, desde el buffer cíclico,
llegan en cualquier orden y repetidas; no hay canal de vuelta para confirmar trama por trama.
CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) sobre header + datos: una trama con errores se
descarta. Todo el payload se blanquea con la secuencia CCSDS-255 del Lab 1, reiniciada en cada
trama como en Proximity-1: rompe las corridas de ceros del header y del relleno, y perder una
trama no desincroniza las siguientes.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from plutoemu import Hardware

from ..fuente import secuencia_pn
from .apagado import tx_seguro
from .modem import modem
from .parametros import ParametrosManchester, ParametrosQPSK
from .pluto import descartar_buffers
from .radio import ConfigRadio

HEADER_BITS = 48
CRC_BITS = 16


# ---------------------------------------------------------------- utilidades de bits
def _uint_a_bits(v: int, n: int) -> np.ndarray:
    return ((v >> np.arange(n - 1, -1, -1)) & 1).astype(np.uint8)


def _bits_a_uint(b: np.ndarray) -> int:
    return int(np.asarray(b, np.uint64) @ (1 << np.arange(len(b) - 1, -1, -1, dtype=np.uint64)))


def crc16_ccitt(bits: np.ndarray) -> int:
    """CRC-16/CCITT-FALSE bit a bit (MSB primero). Vector de prueba: '123456789' → 0x29B1."""
    crc = 0xFFFF
    for b in np.asarray(bits, np.uint8):
        fb = ((crc >> 15) & 1) ^ int(b)
        crc = (crc << 1) & 0xFFFF
        if fb:
            crc ^= 0x1021
    return crc


# ---------------------------------------------------------------- capa de enlace
@dataclass
class CapaEnlace:
    p: ParametrosQPSK | ParametrosManchester = field(default_factory=ParametrosQPSK)
    whitening: bool = True

    def __post_init__(self) -> None:
        self.bits_datos = self.p.bits_payload - HEADER_BITS - CRC_BITS
        if self.bits_datos <= 0:
            raise ValueError("payload demasiado corto para header + CRC")
        self._pn = secuencia_pn("ccsds255", self.p.bits_payload) if self.whitening else None

    def _blanquear(self, b: np.ndarray) -> np.ndarray:
        return b if self._pn is None else np.bitwise_xor(b, self._pn)

    def paquetizar(self, bits: np.ndarray) -> list[np.ndarray]:
        bits = np.asarray(bits, np.uint8)
        n = self.bits_datos
        total = max(1, -(-len(bits) // n))
        if total >= 1 << 16:
            raise ValueError(f"mensaje demasiado largo: {total} paquetes (máximo 65535)")
        out = []
        for seq in range(total):
            datos = bits[seq * n:(seq + 1) * n]
            hdr = np.r_[_uint_a_bits(seq, 16), _uint_a_bits(total, 16), _uint_a_bits(len(datos), 16)]
            cuerpo = np.r_[hdr, datos, np.zeros(n - len(datos), np.uint8)]
            out.append(self._blanquear(np.r_[cuerpo, _uint_a_bits(crc16_ccitt(cuerpo), 16)]))
        return out

    def despaquetizar(self, payload: np.ndarray):
        """(seq, total, datos) o None si falla el CRC o el header es incoherente."""
        b = self._blanquear(np.asarray(payload, np.uint8))
        cuerpo, crc = b[:-CRC_BITS], _bits_a_uint(b[-CRC_BITS:])
        if crc16_ccitt(cuerpo) != crc:
            return None
        seq, total, nb = (_bits_a_uint(cuerpo[i:i + 16]) for i in (0, 16, 32))
        if seq >= total or nb > self.bits_datos:
            return None
        return seq, total, cuerpo[HEADER_BITS:HEADER_BITS + nb].copy()


# ---------------------------------------------------------------- enlace completo
@dataclass
class ResultadoEnvio:
    bits: np.ndarray | None              # mensaje reensamblado (None si faltan paquetes)
    recibidos: int
    total: int
    lecturas: int
    tramas_detectadas: int
    crc_fallidos: int
    cfo_hz: list = field(default_factory=list)
    ebn0_db: list = field(default_factory=list)      # estimada por trama desde la EVM

    @property
    def completo(self) -> bool:
        return self.bits is not None


class Enlace:
    """Envía un vector de bits por el par de Plutos en lotes sobre el buffer cíclico."""

    def __init__(self, sdr_tx, sdr_rx, p=None, radio: ConfigRadio | None = None, *,
                 hw: Hardware | None = None, tramas_por_lote: int = 8,
                 whitening: bool = True, receptor=None):
        self.p = p or ParametrosQPSK()
        self.amplitud = (radio or ConfigRadio()).amplitud_tx(hw or Hardware())
        self.sdr_tx, self.sdr_rx = sdr_tx, sdr_rx
        self.trama, rx = modem(self.p)
        self.capa = CapaEnlace(self.p, whitening)
        self.rx = receptor or rx
        self.k = tramas_por_lote

    def transmitir_lote(self, payloads: list[np.ndarray]) -> None:
        self.sdr_tx.tx_destroy_buffer()        # cambiar la trama exige destruir el buffer
        self.sdr_tx.tx(self.trama.construir_lote(payloads) * self.amplitud)
        descartar_buffers(self.sdr_rx)

    def enviar(self, bits: np.ndarray, max_lecturas_por_lote: int = 100) -> ResultadoEnvio:
        paquetes = self.capa.paquetizar(bits)
        total = len(paquetes)
        recibidos: dict[int, np.ndarray] = {}
        res = ResultadoEnvio(None, 0, total, 0, 0, 0)
        with tx_seguro(self.sdr_tx):
            for i0 in range(0, total, self.k):
                esperados = set(range(i0, min(i0 + self.k, total)))
                self.transmitir_lote(paquetes[i0:i0 + self.k])
                for _ in range(max_lecturas_por_lote):
                    if esperados <= recibidos.keys():
                        break
                    res.lecturas += 1
                    for tr in self.rx.recibir_todas(self.sdr_rx.rx()):
                        res.tramas_detectadas += 1
                        res.cfo_hz.append(tr.cfo)
                        res.ebn0_db.append(tr.ebn0_db)
                        d = self.capa.despaquetizar(tr.bits)
                        if d is None:
                            res.crc_fallidos += 1
                        elif d[1] == total:
                            recibidos.setdefault(d[0], d[2])
        self.sdr_tx.tx_destroy_buffer()
        res.recibidos = len(recibidos)
        if res.recibidos == total:
            res.bits = np.concatenate([recibidos[i] for i in range(total)])
        return res


# ---------------------------------------------------------------- ensayos sin capa de enlace
def ensayo_ber(sdr_tx, sdr_rx, p=None, n_tramas: int = 50, semilla_bits: int = 7,
               umbral: float | None = None, canal=None, radio: ConfigRadio | None = None,
               hw: Hardware | None = None) -> dict:
    """Transmite una trama de bits conocidos y la recibe n veces (buffers independientes).

    Mide % de detección, BER y error de CFO (si se pasa el ``plutoemu.Canal``, que conoce el CFO
    real). Sin capa de enlace.
    """
    p = p or ParametrosQPSK()
    trama, rx = modem(p)
    bits = np.random.default_rng(semilla_bits).integers(0, 2, p.bits_payload).astype(np.uint8)
    with tx_seguro(sdr_tx, hw):
        sdr_tx.tx_destroy_buffer()
        sdr_tx.tx(trama.construir(bits) * (radio or ConfigRadio()).amplitud_tx(hw or Hardware()))
        descartar_buffers(sdr_rx)
        detectadas = errores = 0
        err_cfo, ebn0 = [], []
        for _ in range(n_tramas):
            tr = rx.recibir(sdr_rx.rx(), umbral)
            if tr is None:
                continue
            detectadas += 1
            errores += int(np.count_nonzero(tr.bits != bits))
            ebn0.append(tr.ebn0_db)
            if canal is not None:
                err_cfo.append(abs(tr.cfo - canal.cfo))
        sdr_tx.tx_destroy_buffer()
    nb = detectadas * p.bits_payload
    return dict(tramas=n_tramas, detectadas=detectadas, tasa_deteccion=detectadas / n_tramas,
                errores=errores, bits=nb, ber=errores / nb if nb else float("nan"),
                error_cfo_max_hz=max(err_cfo) if err_cfo else None,
                ebn0_evm_db=float(np.median(ebn0)) if ebn0 else None)


def falsas_alarmas(sdr_rx, p=None, n_buffers: int = 100,
                   umbral: float | None = None, sdr_tx=None) -> dict:
    """Buffers con solo ruido (TX destruido): cuántas tramas se 'detectan'."""
    p = p or ParametrosQPSK()
    if sdr_tx is not None:
        sdr_tx.tx_destroy_buffer()
    _, rx = modem(p)
    n = sum(len(rx.recibir_todas(sdr_rx.rx(), umbral)) for _ in range(n_buffers))
    return dict(buffers=n_buffers, falsas_alarmas=n)
