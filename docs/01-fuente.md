# Laboratorio 1: formateo de la fuente

> Código: [`cda.fuente`](../src/cda/fuente) · Estudio completo: [`notebooks/01_fuente.ipynb`](../notebooks/01_fuente.ipynb)

## Consigna

La guía del Laboratorio N.º 1 (*Formateo de la información y ecualización del histograma*, 2026) pide convertir al
menos dos tipos de fuente en secuencias binarias, caracterizarlas antes y después de un acondicionamiento que acerque
P(0) y P(1) a 0,5 y eleve la entropía, evaluar qué otras propiedades cambia ese método (tasa, representación,
información) y entregar una secuencia final que sirva de entrada al modulador del Laboratorio 2. La técnica queda
abierta. La cátedra agregó tomar como referencia una norma de comunicación satelital: se eligió **CCSDS Proximity-1**,
el enlace UHF entre un rover marciano y un orbitador.

## El caso

| Sentido | Fuente | Qué representa |
|---|---|---|
| Rover → orbitador (retorno) | 150 s de audio del vuelo de Ingenuity grabado por Perseverance (NASA/JPL-Caltech) | señal analógica |
| Orbitador → rover (forward) | parche ASCII de 225 caracteres que agrega claves a la configuración de navegación | texto |

## Decisiones

| Bloque | Decisión | Por qué |
|---|---|---|
| Muestreo | 48 kHz → **16 kHz** (filtro Kaiser β = 5, `resample_poly`) | El 99,99999 % de la energía está debajo de 4 kHz. 32 kHz duplica la tasa (512 kbit/s) sin ganar nada: la SQNR de ida y vuelta pasa de 67,1 dB a 64,7 dB. |
| Cuantización | **16 bits, ley μ bipolar, μ = 9** | La ley μ bipolar con μ chico gana unos 4 dB a la uniforme con 8, 12 y 16 bits. El óptimo está en μ = 8–9 porque el audio nunca pasa de 0,35 de la escala. La variante unipolar comprime cerca de −1, donde no hay muestras. Con 16 bits manda el error del remuestreo, no el del cuantizador. |
| Tasa del audio | 16 kHz × 16 bits = **256 kbit/s** | Con 12 bits se bajaría a 192 kbit/s perdiendo unos 4 dB de punta a punta. |
| Texto | ASCII de 8 bits, MSB primero, solo el parche (1800 bits) | Se manda lo que cambia, no el archivo completo. El parche aplicado a la configuración original da exactamente la actualizada. |
| Acondicionamiento | **Aleatorizador aditivo CCSDS-255** en los dos enlaces (h(x) = x⁸ + x⁶ + x⁴ + x³ + x² + x + 1, estado inicial de unos, reinicio por archivo; CCSDS 211.2-B-3 §3.4.5) | Lleva H₁ del texto de 0,985 a 0,9994. No expande la secuencia, se deshace con el mismo XOR y no multiplica errores. El PN-15 queda por debajo y repite su patrón cada 15 bits. |

## Resultados

| Métrica | Texto sin aleatorizar | Texto con CCSDS-255 | Audio con CCSDS-255 |
|---|---:|---:|---:|
| p₁ | 0,427 | 0,486 | 0,500 |
| H₁ [bit/bit] | 0,985 | 0,9994 | 1,000 |
| H₂ (pares) [bit/par] | 1,931 | 1,997 | 2,000 |
| Racha máxima | 8 | 12 | 25 |

El texto tiene 4,52 bit/carácter de entropía de primer orden: el ASCII de 8 bits deja un 43,5 % de redundancia. El
aleatorizador no comprime nada; solo iguala las proporciones de ceros y unos. Por eso las rachas pueden crecer:
balancear los bits no garantiza transiciones, y eso lo resuelven el código de línea y el sincronismo de los labs
siguientes.

## Lo que pasa al Laboratorio 2

```python
from cda.fuente import bits_audio, bits_texto, bits_a_audio, bits_a_texto

bits_audio()   # 38 412 784 bits: 150 s a 256 kbit/s, ya aleatorizados
bits_texto()   # 1800 bits del parche, ya aleatorizados
```

`bits_a_audio` y `bits_a_texto` deshacen la cadena en el receptor. Los tests fijan la huella SHA-256 de las dos
secuencias, así que cualquier cambio en la cadena de la fuente se detecta.

## Referencias

- CCSDS 211.2-B-3, *Proximity-1 Space Link Protocol — Coding and Synchronization Sublayer*, §3.4.5 (secuencia
  pseudoaleatoria). <https://ccsds.org/Pubs/211x2b3.pdf>
- CCSDS 211.0-B-6 y 211.1-B-4, *Proximity-1 Space Link Protocol* (capa de enlace y física).
- NASA/JPL-Caltech, *Listen to NASA's Ingenuity Mars Helicopter in Flight* (2021), grabado por el micrófono de
  SuperCam. Uso educativo con crédito según las pautas de NASA.
  <https://science.nasa.gov/resource/listen-to-nasas-ingenuity-mars-helicopter-in-flight-2/>
