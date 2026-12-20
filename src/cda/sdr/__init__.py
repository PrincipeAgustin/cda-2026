"""El enlace completo sobre un PlutoSDR (Pluto+), real o emulado con ``plutoemu``.

Usa los bloques de los Labs 1, 2 y 3 (``cda.fuente``, ``cda.modulacion``, ``cda.recepcion``) y
agrega lo que esos labs suponían resuelto: sincronismo, capa de enlace y radio.

    parametros        ParametrosQPSK (retorno, audio) y ParametrosManchester (forward, texto)
    trama, receptor   QPSK: trama STF/LTF/payload/GAP; Schmidl & Cox, CFO grueso+fino, timing, Costas
    manchester        Manchester con portadora residual: idle+ASM, baja FI, portadora como referencia
    enlace            paquetes con header y CRC-16, whitening por trama, envío por lotes, ensayos de BER
    radio             presupuesto de enlace: la Eb/N0 sale de pérdida, ganancias, NF y ADC
    pluto             crear_par("emu" | "emu-medido" | "hw" | "replay") y configurar
    captura           grabación cruda TX/RX y replay sin equipo
    puesta_en_marcha  tono CW, ppm, niveles y Eb/N0 medida en el banco
    apagado           el TX queda apagado al salir, también ante SIGTERM
    validar, aire     comandos ``cda-validar`` y ``cda-aire``
"""

from plutoemu import Hardware, perdida_espacio_libre

from .apagado import sigterm_como_salida, tx_seguro
from .captura import Reproductor, cargar_captura, cargar_config
from .costas import costas_qpsk, ganancias_lazo
from .deteccion import cfo_grueso, metrica_schmidl_cox, plateaus
from .enlace import CapaEnlace, Enlace, ResultadoEnvio, crc16_ccitt, ensayo_ber, falsas_alarmas
from .manchester import ReceptorManchester, TramaManchester, TramaManchesterRecibida
from .modem import modem, muestra_activa, tasa_simbolos
from .parametros import (EBN0_MIN_DB, FS_MAX, FS_MIN_ABSOLUTA, FS_MIN_SIN_FIR, ParametrosManchester,
                         ParametrosQPSK)
from .pluto import PLUTO_RX_URI, PLUTO_TX_URI, configurar, crear_par, descartar_buffers, verificar_fs
from .puesta_en_marcha import estimar_frecuencia, medir_ebn0, medir_ppm, niveles, tono_cw
from .radio import ConfigRadio, elegir_ganancias, factores_forma, perdida_para_ebn0, presupuesto
from .receptor import Receptor, TramaRecibida, cfo_fino_cascada
from .trama import Trama

__all__ = [
    "EBN0_MIN_DB", "FS_MAX", "FS_MIN_ABSOLUTA", "FS_MIN_SIN_FIR", "PLUTO_RX_URI", "PLUTO_TX_URI",
    "CapaEnlace", "ConfigRadio", "Enlace", "Hardware", "ParametrosManchester", "ParametrosQPSK",
    "Receptor", "ReceptorManchester", "Reproductor", "ResultadoEnvio", "Trama", "TramaManchester",
    "TramaManchesterRecibida", "TramaRecibida", "cargar_captura", "cargar_config", "cfo_fino_cascada",
    "cfo_grueso", "configurar", "costas_qpsk", "crc16_ccitt", "crear_par", "descartar_buffers",
    "elegir_ganancias", "ensayo_ber", "estimar_frecuencia", "factores_forma", "falsas_alarmas",
    "ganancias_lazo", "medir_ebn0", "medir_ppm", "metrica_schmidl_cox", "modem", "muestra_activa",
    "niveles", "perdida_espacio_libre", "perdida_para_ebn0", "plateaus", "presupuesto",
    "sigterm_como_salida", "tasa_simbolos", "tono_cw", "tx_seguro", "verificar_fs",
]
