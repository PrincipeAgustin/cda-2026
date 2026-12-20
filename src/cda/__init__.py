"""Enlace digital rover ⇄ orbitador de Comunicación Digital Avanzada.

Cada subpaquete corresponde a una etapa del curso y usa las anteriores:

    fuente      Lab 1: audio y texto → bits (cuantización, aleatorizador, métricas).
    modulacion  Lab 2: bits → forma de onda (QPSK, Manchester, pulsos RRC, canal).
    recepcion   Lab 3: forma de onda con ruido → bits (filtro acoplado, detección, BER).
    sdr         El enlace completo sobre un PlutoSDR real o emulado.
"""

__version__ = "1.0.0"
