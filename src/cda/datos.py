"""Rutas de los archivos de entrada (carpeta ``datos/`` del repositorio)."""

from pathlib import Path

DIR = Path(__file__).resolve().parents[2] / "datos"

AUDIO = DIR / "ingenuity-mono.wav"                  # vuelo de Ingenuity grabado por Perseverance (NASA)
AUDIO_URL = "https://science.nasa.gov/resource/listen-to-nasas-ingenuity-mars-helicopter-in-flight-2/"
CONFIGURACION = DIR / "configuracion-original.txt"  # configuración de navegación del rover
PARCHE = DIR / "parche.txt"                         # lo que el orbitador envía: claves nuevas
CONFIGURACION_ACTUALIZADA = DIR / "configuracion-actualizada.txt"
