# Checklist del ensayo en el banco

Un solo ADALM-Pluto+ que transmite y recibe a la vez: antena en TX1 y antena en RX1 a 15 cm, enlace solo por aire.
Los dos módems se ensayan en **915 MHz** (ISM de la Región 2, 902–928 MHz), no en las portadoras de los labs
(401,6 y 437,1 MHz), que siguen siendo las de por defecto. Opcional: un analizador de espectro con antena a 45 cm.

Con un solo equipo TX y RX comparten el cristal: el CFO es ≈ 0 y solo se ejercita corriendo a mano el LO de RX. La
distancia queda fija; el nivel se controla con la ganancia de TX y de RX. Detalles del equipo:
[`hardware.md`](hardware.md).

## 0. Parámetros

```python
from cda.sdr import ConfigRadio, ParametrosManchester, ParametrosQPSK, crear_par, perdida_espacio_libre

p_ret = ParametrosQPSK(fc=915e6)               # retorno QPSK
p_fwd = ParametrosManchester(fc=915e6)         # forward Manchester (rx_lo = fc − f_if)
radio = ConfigRadio(ganancia_tx_db=-10, ganancia_rx_db=60)   # punto de trabajo
tx, rx, _ = crear_par("hw", p_ret, radio, grabar="qpsk_915")  # graba en salidas/sdr/capturas/
```

`crear_par` elige `rx_buffer`: 2¹⁴ en QPSK y 2¹⁹ en Manchester (la trama de 2048 bits ocupa 170 880 muestras; con 2¹⁸
solo una de cada dos lecturas la contiene entera).

## 1. Antes de transmitir

### Software

- [ ] `uv run pytest tests/test_sdr_*.py -q`: todos pasan.
- [ ] `uv run cda-validar --rapido`: el emulador valida.
- [ ] Imagen del contenedor construida (`docker/sdr.sh`); libiio 0.26 y `pyadi-iio < 1`.
- [ ] `PLUTO_TX_URI` y `PLUTO_RX_URI` con la misma IP (por defecto `ip:192.168.2.1`).

### El Pluto+

- [ ] `docker/sdr.sh iio_info -u ip:<IP>` responde y lista `ad9361-phy`.
- [ ] 915 MHz dentro del rango de LO.
- [ ] Firmware en **1R1T**: `cf-ad9361-lpc` lista 2 canales (con 4 está en 2R2T y el DMA de TX falla al azar).
- [ ] Antenas en TX1 y RX1; el canal 2 sin usar.
- [ ] Ganancia de TX efectiva igual a la pedida (`sdr.tx_hardwaregain_chan0`).
- [ ] **Puerto RX:** con un tono encendido el RX lo ve ≥ 30 dB sobre el piso de la FFT. Si lo ve 4–8 dB arriba,
      falta escribir `rf_port_select` (`configurar` lo hace). No confiar en ninguna lectura antes de este chequeo.

### Radio y entorno

- [ ] Antenas aptas para 915 MHz (las del Pluto cubren 824–960 MHz), con la misma orientación.
- [ ] Posiciones de las antenas (y del analizador) marcadas en la mesa.
- [ ] `niveles`: pico del ADC ≈ −10 a −15 dBFS, sin saturar. Subir RX de a 10 dB.
- [ ] Analizador: atenuación 0 dB, barrido **Continuous**.
- [ ] Potencia mínima y corto alcance.

## 2. Qué se puede medir por aire

| Medición | ¿Por aire? | Motivo |
|---|---|---|
| Frecuencia y ppm del Pluto | Sí, con el analizador | Con el propio RX da ≈ 0: comparte el cristal |
| Forma del espectro (ancho, roll-off, nulo, ráfagas) | Sí | Relativa a la misma señal |
| Fuga de LO e imagen IQ respecto del tono | Sí | Relativas, mismo camino |
| Linealidad de la ganancia de TX | En relativo | Importa la variación |
| `P_FS_TX` absoluta | No | Queda sumada a la pérdida y a las ganancias de antena |
| Armónicos 2fc y 3fc | Solo cualitativo | La antena responde distinto en cada frecuencia |

Por aire se calibra la combinación `P_FS_TX` − L + G_ant con `medir_ebn0` (o `cda-aire ebn0`), que es lo que usa el
presupuesto.

## 3. Ensayos

El orden importa: 1–5 caracterizan el equipo, 6–8 el canal y 9–12 el enlace. Si algo falla al final, los pasos
anteriores dicen si es el TX, el canal o el RX.

| # | Qué hacer | Qué se debería obtener | Para qué |
|---|---|---|---|
| 1 | Barrido 890–940 MHz sin transmitir | Piso y otros usuarios de la ISM (LoRa, RFID) | Interferencia antes de transmitir |
| 2 | `tono_cw` en fc + 100 kHz, TX −10 dB, analizador | Línea en fc + f₀; su corrimiento da ε = Δf/fc | ppm absoluto |
| 3 | Mismo tono: mirar fc y fc − f₀ | Fuga de LO e imagen decenas de dB bajo el tono | DC y desbalance IQ para el emulador |
| 4 | Bajar el TX de a 5 dB | El nivel baja 1 dB por dB | Linealidad |
| 5 | Retorno y forward en el analizador | QPSK: lóbulo de (1 + α)·Rs = 1,38 MHz, huecos del GAP en zero-span. Manchester: línea de portadora, lóbulos a ≈ ±43 kHz | Comparar con la PSD del Lab 2 |
| 6 | Analizador a 2 o 3 distancias, TX fijo | Nivel P(d) | Pérdida contra distancia (en campo cercano no sigue Friis) |
| 7 | `niveles` y `medir_ppm` | Tono ≥ 30 dB sobre el piso, ADC sin saturar, Δf ≈ 0 | Ganancias y RX bien enrutado |
| 8 | `cda-aire ebn0 --modo hw` | L_eq constante entre ganancias | Calibrar el presupuesto |
| 9 | `falsas_alarmas` con el TX apagado | 0 detecciones | Interferencia que dispare el detector |
| 10 | `ensayo_ber` en ambos módems; repetir con `sdr.rx_lo += 1000` | Detección 100 %, BER ≈ 0; CFO ≈ 0 y luego ≈ 1 kHz en módulo, signo opuesto | Receptor completo con CFO ejercitado |
| 11 | `cda-aire recuperar --modo hw --fuente texto`, luego `audio` | Todas las tramas, archivo idéntico | Punta a punta |
| 12 | Bajar el TX de a 10 dB y repetir 10 | BER cerca de la teórica en el borde | Comparar con el emulador |

En el forward `rx_lo` ya está corrido en `f_if`: el desvío del paso 10 se suma sobre ese valor. En hardware
`ensayo_ber` no puede calcular el error de CFO (no conoce el verdadero): leer `tr.cfo` de cada trama.

**Analizador (pasos 2–3).** Barrido continuo: un Single con promedio deja una traza vieja. RBW ≤ 10 kHz (con 300 kHz el
tono se funde con la fuga de LO). Para el ppm, acercar con "Marker Freq to Center": span 1 MHz / RBW 10 kHz, luego
100 kHz / 1 kHz, luego 10 kHz / 100 Hz.

## 4. Resultados de referencia

1R1T, 915 MHz, TX −10 dB, RX 60 dB, antenas a 15 cm.

| Paso | QPSK | Manchester |
|---|---|---|
| 2–3 | Tono a −63 dBm en el analizador a 45 cm (≈ 54 dB de pérdida); fuga de LO −32 dBc; error de LO −2,46 ppm | — |
| 7/10 | 50/50 tramas, BER 0, Eb/N0 por EVM 17–18 dB | 50/50, BER 0, ≈ 35 dB |
| 9 | 0 en 100 buffers | 0 en 100 buffers |
| 10 | ±1 kHz: 50/50, BER 0, estima −968 / +991 Hz | 50/50, BER 0, −998,8 / +1000,3 Hz |
| 11 | 40 000 bits, 42/42 paquetes, 0 CRC fallidos | 12 528 bits, 14/14 paquetes, 0 CRC fallidos |
| 12 | 0 errores hasta −30 dB; −40 dB: BER 1,4·10⁻⁴ con 8,3 dB por EVM; −50 dB: 9/50 tramas | 0 errores hasta −50 dB; −60 dB: BER 6,2·10⁻² |

Barridos de parámetros hechos en el banco (un cambio por vez, cada corrida grabada):

| Barrido | Valores | Mejor |
|---|---|---|
| Ganancia de TX | de a 5 dB | QPSK: la EVM no mejora desde −20 dB; Manchester, desde −30 dB. Con −10 dB sobran ≈ 10 y ≈ 20 dB |
| Bloque y buffer | 768, 1024, 2048 bits | QPSK 1024 bits con 2¹⁴ (65 kbit/s); Manchester 2048 bits con 2¹⁹ (5,2 kbit/s) |
| GAP (QPSK) | 32, 64, 128 símbolos | 32 más rápido; en BER no concluyente. Queda 64 |
| STF (QPSK) | 14, 16, 24 repeticiones | 24 reduce el sesgo del CFO grueso (−379 Hz contra −779); después del fino, todos ≈ 3 Hz. Queda 16 |
| LTF (QPSK) | 16, 32, 64 símbolos por mitad | 16 no sirve (el retardo 32 del CFO fino queda vacío); el receptor lo rechaza. Queda 32 |
| Span del RRC | 4, 6, 10 | 6 (17,9 dB por EVM), coincide con el Lab 2 |
| Backoff digital | 0, −3, −6 dB | 0 dB: con ganancia fija el backoff solo resta potencia |

## 5. Cuidados

- **Estabilidad:** nadie moviéndose cerca al medir BER; antenas fijas.
- **Campo cercano:** a 15 cm (< λ = 33 cm) unos centímetros cambian el nivel. No mover las antenas entre mediciones.
- **Saturación:** subir RX de a 10 dB mirando `niveles`. A TX −5 dB Manchester satura.
- **Señales propias:** todos los ensayos con tramas de `cda.sdr`, nunca el tono DDS interno (`configurar` lo apaga).
- **Apagado:** si un proceso se corta desde afuera, verificar que el TX quedó en −89,75 dB
  (ver [`hardware.md`](hardware.md#apagado-seguro-del-tx)).
