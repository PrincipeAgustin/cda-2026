"""Lab 3: recepción. Canal AWGN, filtro acoplado, muestreo, detección ML/MAP y desempeño.

El receptor del Lab 3 conoce el sincronismo (instante de muestreo, fase y comienzo de los datos); estimarlos es el
trabajo de ``cda.sdr``.
"""

from .awgn import agregar_awgn, configurar_awgn, verificar_ruido
from .deteccion import demapear_bits, demapear_qpsk, detectar_simbolos
from .desempeno import (ebn0_desde_evm_qpsk, ebn0_desde_snr, evm, pb_antipodal_prior, pb_qpsk, pb_qpsk_fase, q,
                        snr_desde_ebn0, wilson)
from .filtro_acoplado import analizar_pulso, filtrar_completo, filtro_acoplado
from .manchester import ReceptorManchester, estimar_fase, pb_teorica
from .muestreo import seleccionar_observaciones

__all__ = [
    "ReceptorManchester", "agregar_awgn", "analizar_pulso", "configurar_awgn", "demapear_bits",
    "demapear_qpsk", "detectar_simbolos", "ebn0_desde_evm_qpsk", "ebn0_desde_snr", "estimar_fase", "evm",
    "filtrar_completo", "filtro_acoplado", "pb_antipodal_prior", "pb_qpsk", "pb_qpsk_fase", "pb_teorica", "q",
    "seleccionar_observaciones", "snr_desde_ebn0", "verificar_ruido", "wilson",
]
