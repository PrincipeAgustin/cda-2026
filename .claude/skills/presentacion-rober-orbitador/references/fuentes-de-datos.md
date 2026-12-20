# De dónde sale cada cifra

Rutas relativas a la raíz del repositorio. Antes de usar una cifra nueva, buscala en estas
fuentes; si cambió un resultado, actualizá la presentación y esta tabla.

| Tema | Dónde está |
|---|---|
| Lab 1 · fuente (audio de Ingenuity, ley μ, parche ASCII, aleatorización) | `notebooks/01_fuente.ipynb`, `docs/01-fuente.md`, `src/cda/fuente/`, `datos/` |
| Lab 2 · modulación (QPSK/BPSK, RRC, sobremuestreo, Manchester con portadora residual, canal) | `notebooks/02_modulacion.ipynb`, `docs/02-modulacion.md`, `src/cda/modulacion/` |
| Lab 3 · recepción (AWGN, filtro acoplado, muestreo, detección, BER, EVM) | `notebooks/03_recepcion.ipynb`, `docs/03-recepcion.md`, `src/cda/recepcion/` |
| SDR · emulador y banco | `docs/04-sdr.md`, `src/cda/sdr/` (parámetros, trama, receptor, enlace, presupuesto), `packages/pluto-emu/` (SimPluto y su calibración, `CALIBRACION` en `plutoemu/perfiles.py`) |
| Registros de los ensayos que cita la página | `presentacion/registros/` (barridos S2 y S7 del emulador, recuperación de archivos, tablas banco/emulador), `presentacion/sdr-datos.js` (barrido S1), `presentacion/recuperacion/` |
| Figuras de los Labs que muestran las fichas | `presentacion/figuras/` |

Las secciones (§) que citan las tablas de abajo y los campos `sec` de los bloques son las de los
notebooks originales de cada Lab; si el notebook del repo numera distinto, actualizá la cita.
El audio es el del vuelo de **Ingenuity** (no InSight) y el enlace de referencia es TGO–M20 con
2048 kbit/s (audio) y 32 kbit/s (texto), no Curiosity–MRO a 256 kbit/s: si encontrás esas
cifras viejas en algún lado, no las uses.

## Orden de los bloques

Los bloques siguen el **orden de operación** de la cadena, porque los paquetes los atraviesan
en ese orden; cada bloque muestra en `sec` la sección del notebook que lo respalda
(notebooks del Lab 2 y del Lab 3).
Donde el notebook explica en otro orden, manda la operación: el sobremuestreo (↑8, Lab 2 § 5)
va antes del filtro RRC (Lab 2 § 4), que interpola la secuencia con ceros intercalados. Los gráficos que antes eran estaciones aparte (espectro, canal con eco, ISI
Manchester, llegada) son ahora pestañas del bloque correspondiente.

| # | Retorno (audio) | Forward (texto) | Notebook |
|---|---|---|---|
| 1–2 | Audio del Lab 1 · Aleatorización | Parche ASCII · Aleatorización | Lab 2, Antecedentes |
| 3 | Tasa binaria | Tasa binaria | Lab 2 § 2.5 |
| 4 | Mapeo (QPSK Gray) | Manchester | Lab 2 § 3 · § 8.1 |
| 5 | Sobremuestreo (↑8) | Portadora residual | Lab 2 § 5 · § 8.2 |
| 6 | Pulso formador (filtro RRC) | IQ del texto (+ espectro, ISI, envolvente) | Lab 2 § 4 · § 8.3–8.5 |
| 7 | Señal IQ (+ espectro) | — | Lab 2 § 6 |
| canal | Canal AWGN (+ eco del Lab 2, ojo con eco) | Canal AWGN (+ eco del Lab 2) | Lab 3 § 3 / § 9.2 · Lab 2 § 7 / § 8.6 |
| Rx 1 | Filtro acoplado | Filtro acoplado | Lab 3 § 4 · § 9.3 |
| Rx 2 | Muestreo | Muestreo | Lab 3 § 5 · § 9.4 |
| Rx 3 | Detector (+ MAP con priors) | Fase y detección (+ desajustes) | Lab 3 § 6 · § 9.5 y § 9.8 |
| Rx 4 | Medición de BER (+ volumen) | Medición de BER | Lab 3 § 7 · § 9.6 |
| Rx 5 | EVM y desajustes | EVM | Lab 3 § 8 · § 9.7 |
| fin | Audio recuperado | Texto recuperado | Lab 3 § 10 |

## Retorno: Labs 1 y 2 (audio)

| Etapa | Cifras | Fuente |
|---|---|---|
| Audio del Lab 1 | 48 kHz, 150,05 s; 16 kHz (SQNR 67,13 dB frente a 64,74 dB a 32 kHz); μ = 9; SNR e2e 41,85 / 63,47 / 67,11 dB (8/12/16 bit); 2 400 799 muestras; 38 412 784 bits | notebook del Lab 1 (selección de frecuencia de muestreo y de cuantizador) |
| Aleatorización | P(1) 0,49940 → 0,49998; H₂ 1,99872 → 2,00000; transiciones 0,5210 → 0,49998 | notebook del Lab 1 (métricas de aleatorización, audio original y CCSDS-255) |
| Tasa binaria | 2048 kbit/s; 150 s (256 kbit/s) frente a 18,8 s; banda BPSK 2,765 MHz; × 8 de banda; −9 dB de E_b | notebook § 2.5 (ficha de la tasa); MRN Handbook R4, tabla 3-20 |
| Mapeo | R_s 2,048 / 1,024 MBd; Ts 0,4883 / 0,9766 µs; η 0,74 / 1,48; d²min/E_b 4 y 4; uso 50 % / 25 % | notebook § 3 (ficha de modulación) y § 10 (trade-off 2) |
| Pulso RRC | α 0,35, span 6; ISI 0,10 % (L = 8); PAPR 3,74 dB; α 0,2 → 5,09 % y 5,09 dB | notebook § 4 (fichas de α y span) y § 10 (trade-off 1) |
| Sobremuestreo | L = 8; F_s 16,384 / 8,192 MS/s; error frente al RC 1,15 / 0,64 / 0,50 / 0,59 % (L = 2/4/8/16); 0,13 / 0,26 / 0,52 / 1,05 M muestras; 65 536 bits = 32 ms; potencia del núcleo 1,000000 | notebook § 5 (ficha de L y tabla de 5.2) |
| Señal IQ | PAPR 3,74 dB en BPSK y QPSK; P(I)/P(Q) 1/0 y 0,5/0,5; 524 329 muestras BPSK | notebook § 6.1 y § 6.4 |
| Espectro | B99 2,388 MHz (BPSK) y 1,192 MHz (QPSK); soporte ideal 2,765 MHz; primer lóbulo ≈ −32 dB | notebook § 6.4 |
| Canal | eco 0,20, τ = 0,5/Rb = 0,244 µs; 4 muestras; ΔG en banda 2,39 dB (QPSK 0,67 dB); ISI 11,08 % (QPSK 4,84 %) | notebook § 7.1 y § 7.3 |
| Llegada | potencia Rx 1,288 (+1,10 dB); ISI sin canal 0,10 %, con canal 11,08 %; archivos `audio-bpsk.npz` y `audio-qpsk.npz` | notebook § 7.2, § 9 y § 11 |

## Forward: Labs 1 y 2 (texto)

| Etapa | Cifras | Fuente |
|---|---|---|
| Parche | 10 líneas, 225 bytes, 1 800 bits, 35 símbolos, LF sin CR; P(1) 0,4272; contenido literal | `datos/parche.txt`; notebook del Lab 1 (caracterización de la fuente textual) |
| Aleatorización | P(1) 0,4856; H₁ 0,9994; H₂ 1,9971; racha 8 → 12 | notebook del Lab 1 (métricas de aleatorización, texto CCSDS-255) |
| Tasa binaria | 32 kbit/s; Tb 31,25 µs; mitad 15,625 µs; 56,25 ms; banda Manchester 86,4 kHz; margen 20,5 dB | notebook § 2.5, § 5 (tabla de parámetros resultantes) y § 8.2 (ficha de β) |
| Manchester | racha sin transición 12 → 1 bit; transiciones por bit 0,47 → 1,52; media −0,029 → 0 | notebook § 8.1 |
| Portadora residual | β 60° (1,047 rad); I 0,5, Q ±0,866; 25 % / 75 % ideal, 25,1 % medido; −1,25 dB para los datos | notebook § 8.2 y § 8.3 |
| RRC directo (IQ) | 512 kS/s; 28 848 muestras; PAPR 3,06 dB (residual); fase máx. 69,39° | notebook § 8.3 |
| Espectro | B99 de datos 77,0 kHz (Manchester) y 53,5 kHz (NRZ) | notebook § 8.3 (salida de la celda de variantes) |
| ISI Manchester | aporte vecino 15,92 % (retención + FIR) → 0,073 % (RRC directo) | notebook § 8.5 |
| Canal | τ igual que en audio → 0,125 muestra; Kaiser de 17 coeficientes; directo en n = 8, eco en 8,125; error 2,6·10⁻⁶ | notebook § 8.6 |
| Llegada | envolvente 0,501–1,422; fase máx. 69,39° | notebook del Lab 2, envolvente y fase del texto |

## Lab 3 (receptor)

Fuente general: el notebook del Lab 3 (texto y salidas) en su caso nominal del retorno y en el
ensayo del forward. Los casos exploratorios con α = 0,5 y α = 0 no se usan.

| Bloque | Cifras | Fuente |
|---|---|---|
| Canal (retorno) | $E_b = P_s F_s/R_b$, SNR por muestra γ/4; medido 6,001 dB; 18 de 18 controles; corr. I/Q 1,5·10⁻⁴; media y varianza I/Q | salida `ruido` del notebook, notebook § 3 |
| Filtro acoplado (retorno) | 49 coef.; retardo 24 + 24 = 48; ISI 0,103 %; lóbulos −31,2 / −62,3 dB; banda 1,3824 MHz | salida `filtro` del notebook, salida de la celda de § 4 |
| Muestreo (retorno) | $n_k = 48 + 8k$; 32 768 símbolos; EVM sin ruido 0,242 %; δ = ±1 sin ruido 17,1 % | salida `sin_ruido` del notebook, notebook § 5 |
| Detector | 0 diferencias ML/MAP; 22 errores en 4 000 símbolos, todos de 1 bit; MAP con P(0) = 0,7 y 0,9 | notebook § 6, salida `priors` del notebook |
| BER (retorno) | seis puntos con bits, errores, BER, IC de Wilson y teoría; volumen por punto | salida `curva` del notebook, salida `plan` del notebook, notebook § 7 |
| EVM y desajustes (retorno) | EVM por punto; 35,492 % frente a 35,439 %; fase 15° → 1,131 % (1,85 dB); δ ±1 → 0,613 / 0,658 % | salida `curva` del notebook, salida `desajustes` del notebook, tabla de la celda 47 |
| Audio recuperado | ≈ 140 bits erróneos a 10 dB, ≈ 24 dB de SNR a 8 dB, ≈ 6 dB a 4 dB (150 s completos) | texto del notebook § 10.3 |
| Canal (forward) | Fs 512 kHz, 16 muestras/bit; medido 6,019 dB; media, varianza y corr. I/Q | notebook § 9.2 |
| Filtro acoplado (forward) | 57 coef., D = 56, ISI 0,073 %, Σ p_b ≈ 5,9·10⁻¹⁷ | salida `filtro` del notebook, notebook § 9.3 |
| Muestreo (forward) | $n_k = 56 + 16k$; EVM sin ruido 0,16 %; δ ±1 → 1,40 % | salida `sin_ruido` del notebook, salida `desajustes` del notebook |
| Fase y detección | 0,69 / 0,90 / 0,69 % (ideal, 15° sin corregir, corregida); θ̂ 15,07° ± 0,84° (teoría 0,96°, 37 bloques) | salida `desajustes` del notebook, notebook § 9.8 |
| BER y EVM (forward) | seis puntos; 5 de 6 dentro del IC; 233 frente a 202 errores a 8 dB; EVM 57,84 % frente a 57,87 % | salida `curva` del notebook, notebook § 9.6–9.7 |
| Texto recuperado | 9 errores en el bloque de 6 dB; ≈ 13 esperados por paquete a 6 dB | salida `deteccion` del notebook; 1 800 · $P_b$ |

## Datos reales embebidos

- `TEXTO`: el parche ASCII (`datos/parche.txt`). Con `PN255` (la recurrencia CCSDS-255 de
  `src/cda/fuente/aleatorizador.py`) da `TXT_BITS`, los mismos bits que transmite el Lab 3.
- `AUDIO_B64`: bits 10 752 000 a 11 007 999 (segundo 42 a 43) del audio acondicionado y
  aleatorizado del Lab 1, empaquetados MSB primero; la PN arranca en la fase
  10 752 000 mód 255 = 180. Se eligió ese segundo porque tiene la mayor RMS del vuelo. Para
  regenerarlo: `np.packbits(bits[off:off+256000])` sobre los bits de `cda.fuente.cadena.bits_audio()`.

## Cifras en vivo

Las calcula la página con su propia simulación (otras semillas que el notebook) y se rotulan
«en vivo» en rosa: BER, IC de Wilson, EVM, θ̂, constelación, ojo, texto recibido y audio
recibido. A 6 dB deben caer cerca de las del notebook; si no, el error está en la simulación.

## Cifras derivadas en la propia animación

Se calculan a partir de las anteriores; si cambian las de base, recalculalas:

- Ancho ideal BPSK `(1+α)Rs` = 2,765 MHz.
- ISI de las cascadas (0,1033 % y 0,0727 %), respuesta en frecuencia del RRC, amplitud útil con δ = 1 muestra (97,3 %) y peso en dB de cada bit de la ley μ: se calculan en la página con `P49`, `PB57` y `muDec`.
- |H(0)|² = 1,44 → +1,58 dB en el diagrama del canal de audio.
- Variación de |H| del canal de texto en ±43,2 kHz: < 0,01 dB (≈ 0,003 dB con `H(f)`).
- 1 800 bits a 32 kbit/s = 56,25 ms; 38 412 784 bits / 16 = 2 400 799 muestras.

## Etapa SDR

| Tema | Cifras | Fuente |
|---|---|---|
| Parámetros de los enlaces | retorno 8,192 MS/s, 8 muestras por símbolo, STF 32 + LTF 64 + datos 512 + guarda 64; ida 2,56 MS/s, L = 40, idle 64 + ASM 24, paquete 2048 bits | `src/cda/sdr/parametros.py` |
| Presupuesto y potencia | `p_fs_tx_dbm`, factores de forma, pérdida 64,28 dB | `src/cda/sdr/radio.py` |
| Barrido S1 (ganancia) | detección, BER, Eb/N0 por EVM y por potencia, banco y emulador | `presentacion/sdr-datos.js`, `presentacion/registros/sim_vs_real/` |
| Barridos S2 (bloque y búfer) y S7 (backoff) del emulador | lecturas, tasa útil, errores | `presentacion/registros/s2_emulador.json`, `s2_forward_emulador.json`, `s7_emulador.json` (los lee el generador) |
| Recuperación de archivos | paquetes, lecturas, CRC fallidos, tasa útil, BER, SNR del audio | `presentacion/registros/recuperado/*/resumen.json` (los lee el generador), `presentacion/recuperacion/` |
| Calibración del emulador | pérdida, piso, CFO residual por enlace | `CALIBRACION` en `packages/pluto-emu/src/plutoemu/perfiles.py` |
| Fotos del analizador y del montaje | Anritsu MS2038C, 14/12/2026 | `presentacion/analizador/` |

Las cifras de los barridos por aire del banco (S3 a S7) que citan las fichas salen de los
ensayos del banco; las que tienen registro publicado están en `presentacion/registros/`. Si
agregás una cifra del banco sin registro en el repo, decilo en la ficha.
