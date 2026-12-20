# pluto-emu

Emulador del PlutoSDR (ADALM-Pluto / Pluto+, AD9363) para probar una cadena DSP sin el equipo.
`plutoemu.Pluto` imita el subconjunto de `adi.Pluto` que usa un transmisor y un receptor
(`tx()`, `rx()`, frecuencias, ganancias, buffers) y trabaja en unidades físicas: la SNR no es un
parámetro, sale de la potencia del TX, la pérdida del canal, la figura de ruido y las ganancias.
Lo que se ajusta es lo mismo que en el banco: atenuación de TX, ganancia de RX, distancia.

Depende solo de numpy.

## Instalación

```bash
uv add "pluto-emu @ git+https://github.com/PrincipeAgustin/cda-2026.git#subdirectory=packages/pluto-emu"
```

```bash
pip install "pluto-emu @ git+https://github.com/PrincipeAgustin/cda-2026.git#subdirectory=packages/pluto-emu"
```

## Uso

```python
import numpy as np
import plutoemu

tx, rx, canal = plutoemu.par(perdida_db=60.0, seed=1)   # dos Plutos que comparten un canal
for s in (tx, rx):
    s.sample_rate = 4_000_000
    s.tx_lo = s.rx_lo = 915_000_000
    s.rx_rf_bandwidth = s.tx_rf_bandwidth = 4_000_000
tx.tx_cyclic_buffer = True                  # el emulador solo modela el buffer cíclico
tx.tx_hardwaregain_chan0 = -10.0
rx.gain_control_mode_chan0 = "manual"
rx.rx_hardwaregain_chan0 = 30.0
rx.rx_buffer_size = 2**14

n = np.arange(4000)
tx.tx(2**14 * np.exp(2j * np.pi * 100e3 * n / 4e6))   # tono de 100 kHz a fondo de escala
y = rx.rx()                                           # complex64, cuentas del ADC (±2^11)
print(canal.cfo, 10 * np.log10(np.mean(np.abs(y) ** 2) / 2048**2), "dBFS")
```

Una ráfaga QPSK se manda igual: los símbolos, sobremuestreados y filtrados, escalados a cuentas
(pico por componente ≤ 2^14) y con ceros entre tramas si se quiere un GAP.

Un solo equipo que transmite y recibe (1R1T) es un único `Pluto`. Como hay un solo oscilador,
conviene `ppm_tx = ppm_rx`:

```python
sdr = plutoemu.Pluto(canal=plutoemu.Canal(perdida_db=60.0, ppm_tx=1.0, ppm_rx=1.0))
```

`rx()` siempre lee lo último que se transmitió en su `Canal`, con la atenuación y el `tx_lo` del
Pluto que lo transmitió.

### Pasar al equipo real

Se cambia la construcción y nada más:

```python
import adi
sdr = adi.Pluto("ip:192.168.2.1")      # en lugar de plutoemu.Pluto(...)
```

Atributos emulados: `sample_rate`, `rx_lo`, `tx_lo`, `rx_rf_bandwidth`, `tx_rf_bandwidth`,
`rx_buffer_size`, `tx_cyclic_buffer`, `gain_control_mode_chan0`, `rx_hardwaregain_chan0`,
`tx_hardwaregain_chan0`, `dds_scales`, `uri`, `tx()`, `rx()`, `tx_destroy_buffer()` y
`_set_iio_attr`/`_get_iio_attr_str` solo para `("voltage0", "rf_port_select", False)`. Los
valores iniciales son los de un `adi.Pluto` recién conectado (2,5 MS/s, LOs en 2,4 GHz, 2 MHz de
ancho, buffer de 1024, TX no cíclico, AGC `slow_attack`, TX −10 dB).

`Pluto(..., puerto_rx_sin_enrutar=True)` reproduce un clon Pluto+ que reporta `A_BALANCED` pero no
conecta la entrada RX hasta que se escribe `rf_port_select`: hasta entonces `rx()` da solo ruido.

## Modelo

Potencias en mW, `x` en cuentas de `tx()`, `y` en cuentas del ADC. Constantes en `Hardware`.

1. **DAC.** Cada componente se recorta a ±2^14. Un tono complejo a fondo de escala con
   `tx_hardwaregain_chan0 = G_tx` entrega P_FS_TX + G_tx dBm (P_FS_TX = 7 dBm, estimado).
2. **Ruido del TX.** Opcional, `ruido_tx_rel_db`: ruido blanco de potencia R·⟨|x|²⟩ sumado a las cuentas.
3. **Pérdida.** s = x · √(10^((P_FS_TX + G_tx − L)/10)) / 2^14; L es `perdida_db`
   (`perdida_espacio_libre` da 20·log(4πd/λ) − G_ant + L_des).
4. **Piso de EVM del TX.** Ruido de varianza ⟨|s|²⟩ · 10^(EVM/10) · fs/B, que en la banda B
   queda EVM dB por debajo de la señal (EVM = −34 dB, hoja de datos; B = `ancho_evm_hz` o el
   `tx_rf_bandwidth` del TX).
5. **Relojes.** ε = ppm·10⁻⁶. El buffer se repite (cíclico) y se remuestrea con razón
   (1+ε_tx)/(1+ε_rx) desde un punto al azar, por interpolación lineal. Offset de frecuencia
   Δf = tx_lo·(1+ε_tx) − rx_lo·(1+ε_rx), con fase inicial al azar.
6. **Multipath.** Convolución con la FIR `multipath`.
7. **Ruido de fase.** Paseo aleatorio: a la fase se suma la suma acumulada de N(0, `ruido_fase_rad2`).
8. **Ruido térmico.** N = k·T·NF·fs referido a la entrada (NF = 3 dB, hoja de datos).
9. **Ganancia RX.** Una entrada de P_FS_RX0 − G dBm llena el ADC (P_FS_RX0 = −5 dBm, estimado):
   y = r · 2^11 / √(10^((P_FS_RX0 − G)/10)). En modo `manual`, G = `rx_hardwaregain_chan0`; en
   otro modo un AGC elige G para que el RMS quede en −12 dBFS. G se recorta a [−3, 71] dB.
10. **Desbalance IQ.** y = I + j·g·(Q·cos φ + I·sen φ), con g = `iq_ganancia_db`, φ = `iq_fase_deg`.
11. **DC.** Se suma `dc`·2^11.
12. **ADC.** Recorte a [−2048, 2047] y redondeo a entero (12 bits).

Con la misma semilla (`Canal(seed=...)`) la secuencia de buffers es la misma.

## Perfil medido

```python
from plutoemu.perfiles import canal_pluto_plus_915
tx, rx, canal = plutoemu.par(canal_pluto_plus_915("qpsk", fs=8_192_000, seed=1))
```

Calibrado con un Pluto+ medido el 14/12/2026 a 915 MHz, TX y RX en el mismo equipo (1R1T),
antenas a 15 cm, RX manual en 60 dB, con dos módems: QPSK a 8,192 MS/s y Manchester a 2,56 MS/s.
De las capturas salen:

- `p_fs_rx0_dbm` efectivo, que con NF = 3 dB da el ruido medido con TX apagado (−40,3 dBFS en
  QPSK, −42,2 dBFS en Manchester).
- `perdida_db` (65,2 / 64,3 dB), del ajuste de la potencia recibida en barridos de atenuación TX.
- CFO residual de décimas de Hz (oscilador compartido), desbalance IQ (−0,04 dB, 2,7°) y ancho de
  línea (0,087 Hz) de un tono de 250 kHz.
- En QPSK, la respuesta en banda del equipo como FIR de 5 taps: es lo que fija el piso de Eb/N0
  por EVM. `ruido_tx_rel_db` = −37 dB es una cota superior medida fuera de banda.
- En Manchester, `ruido_tx_rel_db` = −17,1 dB está ajustado para reproducir el piso de Eb/N0 por
  EVM medido (≈ 35 dB); no es una medición directa.

El piso de EVM de `Hardware` se desactiva: el ruido del TX lo pone `ruido_tx_rel_db`. Cualquier
argumento de `Canal` (y `cfo_hz`) se puede pisar por nombre.

## Límites

Comparado con el banco a 915 MHz, con el mismo receptor y ajustes:

- En QPSK la Eb/N0 estimada por EVM coincide dentro de ~1 dB; por potencia, dentro de ~1,5 dB.
- En Manchester el modelo genérico (`Canal()`) da Eb/N0 por EVM 4–7 dB **mejor** que el equipo,
  aunque la potencia coincide dentro de ~2 dB: el equipo tiene una degradación que el modelo no
  explica. El perfil medido la reemplaza por un ruido ajustado, no la modela.
- Cerca de la sensibilidad, dos corridas del propio banco a igual ganancia dan BER distintas. El
  emulador reproduce la tendencia y la región de transición, pero la ganancia sola no alcanza
  para predecir una BER de campo.
- Cada `rx()` empieza en un punto y una fase al azar del buffer cíclico: no hay continuidad entre
  lecturas ni deriva lenta. El retardo fraccional y la SRO se aplican por interpolación lineal,
  que deforma un poco el pulso y atenúa el ruido blanco del TX (pasos 2 y 4) entre 0 y 3 dB
  según la fracción de muestra de cada lectura.
- El ruido del TX se suma al buffer antes de repetirlo: dentro de una lectura, sus repeticiones
  llevan la misma realización. Los errores de copias repetidas pueden correlacionarse distinto
  que en el equipo.
- La calibración es de una sola placa con referencia compartida y antenas a 15 cm. Quedan sin
  medir la deriva entre dos equipos, la parte del acople interno y el alcance a distancia. Las
  constantes marcadas como estimadas (P_FS_TX, P_FS_RX0, rango de ganancia RX) son para medir con
  el equipo propio.
- No modela el DDS, el modo 2R2T, el buffer TX no cíclico, la saturación analógica previa al ADC
  ni la compresión del amplificador de TX.

## Licencia

MIT. Copyright (c) 2026 Agustín Principe y Luciano Somaré Giordanino.
