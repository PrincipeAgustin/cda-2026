"""Lab 1: formateo de la fuente. Audio y texto pasan a bits listos para modular."""

from .aleatorizador import aleatorizar, secuencia_pn
from .audio import SenalAudio, escribir_wav, leer_wav, remuestrear
from .cadena import (BITS_MUESTRA, CUANTIZADOR, FS_AUDIO, MU, SECUENCIA, audio_a_bits, audio_del_rover,
                     bits_a_audio, bits_a_texto, bits_audio, bits_texto, texto_a_bits)
from .cuantizacion import (Cuantizador, SenalCuantizada, bits_a_indices, cuantizar, indices_a_bits,
                           reconstruir)
from .metricas import estadisticas_bits, fidelidad
from .texto import (Configuracion, analizar_configuracion, aplicar_parche, estadisticas,
                    leer_configuracion)

__all__ = [
    "BITS_MUESTRA", "CUANTIZADOR", "Configuracion", "Cuantizador", "FS_AUDIO", "MU", "SECUENCIA",
    "SenalAudio", "SenalCuantizada", "aleatorizar", "analizar_configuracion", "aplicar_parche",
    "audio_a_bits", "audio_del_rover", "bits_a_audio", "bits_a_indices", "bits_a_texto", "bits_audio",
    "bits_texto", "cuantizar", "escribir_wav", "estadisticas", "estadisticas_bits", "fidelidad",
    "indices_a_bits", "leer_configuracion", "leer_wav", "reconstruir", "remuestrear", "secuencia_pn",
    "texto_a_bits",
]
