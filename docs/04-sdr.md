# El enlace sobre un PlutoSDR

> Código: [`cda.sdr`](../src/cda/sdr) · Estudio completo: [`notebooks/04_sdr.ipynb`](../notebooks/04_sdr.ipynb) ·
> Emulador: [`plutoemu`](../packages/pluto-emu) · Pruebas: `tests/test_sdr_*.py` ·
> Hardware: [`sdr/hardware.md`](sdr/hardware.md) · Ensayo en el banco: [`sdr/checklist-banco.md`](sdr/checklist-banco.md)

## Problema

Los Labs 2 y 3 suponían el sincronismo resuelto: el receptor sabía dónde empezaba cada símbolo, la portadora llegaba
sin corrimiento y la Eb/N0 se imponía. Un Pluto+ que transmite y recibe por aire no da nada de eso. El receptor tiene
que encontrar la trama en un buffer que empieza en cualquier lado, estimar y corregir el corrimiento de frecuencia
(CFO), seguir la fase y decidir. Los bits llegan agrupados en tramas que pueden repetirse o perderse, y la Eb/N0 sale
de la radio, no de un parámetro.

`cda.sdr` agrega esas piezas sin cambiar la forma de onda de los labs: QPSK Gray + RRC (α 0,35, span 6, L 8) a
2,048 Mbit/s para el audio, y Manchester con portadora residual (β = 60°) a 32 kbit/s para el texto.

## Retorno: QPSK con preámbulo

| Parte | Largo | Para qué |
|---|---|---|
| STF | 16 repeticiones de un patrón de 2 símbolos | detección (Schmidl & Cox) y CFO grueso |
| LTF | 2 mitades iguales de 32 símbolos | timing y CFO fino |
| Payload | 512 símbolos (1024 bits) | datos |
| GAP | 64 símbolos en cero | separa tramas del buffer cíclico |

El receptor (`Receptor`) hace, en orden:

1. **Detección.** Métrica de Schmidl & Cox sobre la señal filtrada con el RRC: la autocorrelación con retardo de un
   período del STF, normalizada por la energía. La meseta del STF supera el umbral; el ruido no. Filtrar antes deja
   afuera el ruido fuera de banda (fs = 8 Rs).
2. **CFO grueso.** La fase de la autocorrelación sumada sobre la meseta. Alcanza ±Rs/4 (±256 kHz).
3. **Timing.** Correlación cruzada con la forma de onda conocida del LTF (filtro adaptado más correlación): el pico
   da el inicio de la trama con resolución de una muestra. Después, filtro acoplado RRC y diezmado como en el Lab 3.
4. **CFO fino en cascada.** Fase de la correlación del LTF consigo mismo con retardos de 8 y 32 símbolos: el primero
   tiene rango para el residuo del grueso y el segundo, la precisión. Queda un error de decenas de Hz (en el emulador, hasta unos 30 Hz entre tramas; en el banco, de 9 a 32 Hz), que absorbe el lazo de Costas.
5. **Fase y amplitud** del canal con el LTF conocido: resuelven la ambigüedad de 90° de QPSK.
6. **Costas QPSK.** Lazo PI de segundo orden que sigue la fase residual símbolo a símbolo sobre el payload.

## Forward: Manchester a baja FI

La trama es idle `352EF853` ×2 + ASM `FAF320` + payload de 2048 bits. El LO de RX se corre 200 kHz (baja FI,
`rx_lo = fc − f_if`) para que la línea de portadora no caiga sobre el DC, que borran la resta de media y el tracking
del AD936x. El receptor (`ReceptorManchester`) encuentra la línea de portadora con una FFT (CFO grueso; el código
Manchester deja un nulo en el centro y la línea sobresale), la recupera con un promedio móvil y la usa como referencia
de fase absoluta: es la ventaja de la portadora residual, no hace falta Costas ni hay ambigüedad. Después busca el
preámbulo de 88 bits por correlación y decide con el filtro acoplado al pulso de bit del Lab 3.

**Único cambio impuesto por el hardware: L = 8 → 40 en Manchester.** Con L = 8, 32 kbit/s darían 512 kSps, debajo del
mínimo del AD9363 sin FIR de interpolación (2,083 MSps). Con L = 40 quedan 2,56 MSps. La forma del pulso no cambia:
`cda.modulacion.filtro_bordes(α, span, L)` es el mismo filtro del Lab 3 con más muestras por mitad.

## Capa de enlace

`CapaEnlace` arma paquetes con número de secuencia, total de paquetes, cantidad de bits útiles y CRC-16/CCITT-FALSE, y
los blanquea con el CCSDS-255 reiniciado en cada trama (como Proximity-1). Los headers hacen falta porque el TX repite
un lote de tramas en un buffer cíclico y el RX lee ventanas sueltas: las tramas llegan desordenadas, repetidas o
faltan, y no hay canal de vuelta. El blanqueo rompe las rachas de ceros de headers y relleno. `Enlace.enviar` manda
lotes de 8 tramas hasta tener todas con CRC válido.

## La Eb/N0 sale del presupuesto

`presupuesto(p, perdida_db, radio)` calcula la potencia en el ADC y la Eb/N0 desde la potencia de fondo de escala del
TX, la ganancia de TX, el factor de forma de la señal, la pérdida, la ganancia y la NF del RX y el piso de EVM del TX.
`elegir_ganancias` busca la ganancia de TX que da Eb/N0 ≥ 10 dB + 3 dB de margen sin saturar el ADC, y
`perdida_para_ebn0` resuelve la pérdida para una Eb/N0 dada. En el emulador la Eb/N0 nunca es un parámetro: se elige la
pérdida.

## Resultados

Un solo Pluto+ en 1R1T, 915 MHz, antenas TX1/RX1 a 15 cm, RX 60 dB. "Emulador" es `crear_par("emu")` con la pérdida
calibrada (67,7 dB) y relojes en 0 ppm; "banco" es el Pluto+ real. La Eb/N0 por potencia sale del exceso de potencia
con el TX encendido; la de EVM, de las decisiones después de sincronizar.

| Módem | TX | Eb/N0 por potencia, emulador / banco | Eb/N0 por EVM, emulador / banco |
|---|---:|---:|---:|
| QPSK | −30 dB | 16,3 / 16,4 dB | 14,7 / 15,7 dB |
| QPSK | −20 dB | 26,3 / 27,7 dB | 19,2 / 19,8 dB |
| QPSK | −10 dB | 36,3 / 36,5 dB | 20,0 / 20,3 dB |
| Manchester | −30 dB | 32,8 / 34,3 dB | 30,6 / 23,3 dB |
| Manchester | −20 dB | 42,8 / 42,7 dB | 34,3 / 29,0 dB |
| Manchester | −10 dB | 52,8 / 50,6 dB | 34,9 / 30,6 dB |

En las seis condiciones los dos detectaron 20/20 tramas sin errores. La potencia sigue a la ganancia; la EVM se
estanca (≈ 17–20 dB en QPSK desde TX −20, ≈ 35 dB en Manchester desde TX −30): el enlace lo limita el piso de EVM del
equipo y del receptor (timing de una muestra, sin interpolador), no el ruido. En QPSK el emulador genérico (`emu`) coincide con el banco
en 1 dB; en Manchester queda 4–7 dB arriba por EVM, y el perfil medido hasta 9 dB a TX −30 dB. El modo `emu-medido` usa un canal calibrado con estas mediciones
(piso de ruido, ruido del TX, meseta de EVM).

**Cerca del límite.** Bajando el TX de a 10 dB con QPSK: sin errores hasta −30 dB; a −40 dB, BER 1,4·10⁻⁴ con Eb/N0
por EVM 8,3 dB (teórica 1,2·10⁻⁴); a −50 dB, 9/50 tramas. Manchester: sin errores hasta −50 dB (10,6 dB); a −60 dB,
BER 6,2·10⁻². Dos corridas del mismo banco a igual ganancia dan BER distintas en el borde: una ganancia no fija una
Eb/N0 repetible.

**De punta a punta.**

| Ensayo | Bits entregados | Errores finales | Tramas rechazadas por CRC | Tasa útil |
|---|---:|---:|---:|---:|
| Texto (Manchester) | 1800 | 0 | 0/2 | 1,5 kbit/s |
| Audio, 10 s (QPSK) | 2 560 000 | 0 | 2/3384 | 82,8 kbit/s |
| Audio, 150 s (QPSK) | 38 412 784 | 0 | 72/52 747 | 76,6 kbit/s |

Cero errores en el archivo no es BER cero en el canal: es el resultado después del CRC y las repeticiones. La SNR del
audio recuperado contra el enviado da ∞ (error nulo); contra el audio a 16 kHz antes de cuantizar manda la
cuantización, y contra la grabación original, el remuestreo del Lab 1 (67 dB). La tasa útil queda debajo de los
256 kbit/s de la fuente: la entrega es íntegra pero diferida (cambios de lote, lecturas y Python).

Con el TX apagado: 0 falsas detecciones en 100 buffers por módem. CFO forzado con ±1 kHz en el LO de RX: QPSK estima
−968/+991 Hz y Manchester −998,8/+1000,3 Hz, todo sin errores (el signo es opuesto al corrimiento aplicado).

## Cómo correrlo

```bash
uv run pytest tests/test_sdr_*.py -q        # todo en el emulador, sin hardware
uv run cda-validar --rapido                 # curvas de BER, CFO/SRO y presupuesto (salidas/sdr/)
uv run cda-aire recuperar --fuente texto    # bits del Lab 1 por el enlace emulado y de vuelta
uv run cda-aire ebn0 --modo emu-medido      # Eb/N0 medida frente al presupuesto
```

En Python:

```python
from cda import fuente
from cda.sdr import Enlace, ParametrosQPSK, crear_par, elegir_ganancias

p = ParametrosQPSK()
radio, pres, avisos = elegir_ganancias(p, perdida_db=60)     # Eb/N0 y nivel de ADC desde el hardware
tx, rx, canal = crear_par("emu", p, radio, perdida_db=60, ppm_tx=0.5, ppm_rx=-0.5)
res = Enlace(tx, rx, p, radio).enviar(fuente.bits_audio(2))
```

Para pasar al equipo solo cambia el modo: `crear_par("hw", p, radio)` (URIs en `PLUTO_TX_URI` / `PLUTO_RX_URI`), y
todo corre dentro del contenedor con libiio:

```bash
docker/sdr.sh uv run --extra hw cda-aire recuperar --modo hw --fuente audio --segundos 10
```

Cada corrida en hardware graba las muestras crudas en `salidas/sdr/capturas/`; `crear_par("replay", captura=...)` las
vuelve a pasar por el receptor sin el equipo.
