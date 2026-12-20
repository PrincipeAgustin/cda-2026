# Laboratorio 3: recepción, detección y desempeño

> Código: [`cda.recepcion`](../src/cda/recepcion) · Estudio completo: [`notebooks/03_recepcion.ipynb`](../notebooks/03_recepcion.ipynb)

## Consigna

La guía del Laboratorio N.º 3 (*Recepción digital, detección y evaluación del desempeño*, 2026) pide partir de la IQ
del Laboratorio 2 sin modificarla, sumarle ruido AWGN con un Eb/N0 controlado, diseñar el filtro acoplado, ubicar los
instantes de muestreo, decidir con un criterio ML o MAP justificado, reconstruir los bits y medir la BER frente a la
teoría. Agrega la EVM como métrica complementaria y discutir dónde deja de equivaler a la BER. El sincronismo puede
suponerse conocido; el canal selectivo del Lab 2 queda fuera de la curva principal.

## Qué supone el receptor

El receptor del Lab 3 es el mejor posible frente al ruido **con todo lo demás resuelto**:

- sabe dónde empiezan los datos (el bloque llega entero y alineado);
- muestrea en el pico de la cascada: n = D + 8k en QPSK (D = 48) y n = D + 16k en Manchester (D = 56);
- conoce la fase de la portadora y la ganancia del transmisor;
- el único deterioro es AWGN.

## Decisiones

| Bloque | Decisión | Por qué |
|---|---|---|
| Modulación del audio | **QPSK Gray**, no la BPSK del informe del Lab 2 | El Lab 2 generó las dos. A igual Eb, QPSK tiene la misma BER, ocupa la mitad de banda y de Fs (8,192 contra 16,384 MHz) y con el eco del Lab 2 ve 0,67 dB de variación en banda contra 2,39 dB. No es el modo de vuelo documentado (BPSK), y el costo es recuperar la fase de dos ramas. |
| Eb/N0 | Energía **total** por bit de información, con Ps medida en el núcleo de la IQ transmitida, portadora incluida | Una sola convención para los dos enlaces. Con la energía de los datos la curva Manchester sería la de BPSK y el costo de la portadora quedaría oculto. |
| Filtro receptor | Acoplado al RRC (QPSK) y al pulso de bit completo p(t) − p(t − Tb/2) (Manchester) | Maximiza la SNR en el instante de decisión (Cauchy–Schwarz). RRC ∗ RRC es un coseno alzado: sin ISI salvo el recorte a 6 símbolos (0,10 % máximo). El pulso Manchester tiene suma nula y rechaza la portadora. |
| Decisión | ML: signos de I y Q (QPSK), signo de Q (Manchester) | El aleatorizador del Lab 1 deja los bits equiprobables y entonces MAP = ML. ML no necesita estimar σ². |
| Volumen de la BER | ~200 errores esperados por punto, mínimo 65 536 bits; IC de Wilson al 95 % | Error relativo típico de 7 %. Wilson se porta bien con proporciones chicas. |

## Resultados

Mismos bits (los primeros 65 536 de `bits_audio()` y los 1800 de `bits_texto()`), mismas semillas y mismo receptor que
el Lab 3 entregado: los conteos coinciden exactamente con los de aquella entrega.

| Enlace, Eb/N0 | Errores / bits | BER medida | IC 95 % | Teoría |
|---|---:|---:|---:|---:|
| QPSK, 0 dB | 5180 / 65 536 | 7,90·10⁻² | [7,70; 8,11]·10⁻² | 7,86·10⁻² |
| QPSK, 2 dB | 2505 / 65 536 | 3,82·10⁻² | [3,68; 3,97]·10⁻² | 3,75·10⁻² |
| QPSK, 4 dB | 785 / 65 536 | 1,20·10⁻² | [1,12; 1,28]·10⁻² | 1,25·10⁻² |
| QPSK, 6 dB | 334 / 131 072 | 2,55·10⁻³ | [2,29; 2,84]·10⁻³ | 2,39·10⁻³ |
| QPSK, 8 dB | 214 / 1 048 576 | 2,04·10⁻⁴ | [1,79; 2,33]·10⁻⁴ | 1,91·10⁻⁴ |
| QPSK, 10 dB | 196 / 51 707 904 | 3,79·10⁻⁶ | [3,30; 4,36]·10⁻⁶ | 3,87·10⁻⁶ |
| Manchester, 0 dB | 7437 / 66 600 | 1,12·10⁻¹ | [1,09; 1,14]·10⁻¹ | 1,10·10⁻¹ |
| Manchester, 2 dB | 4080 / 66 600 | 6,13·10⁻² | [5,95; 6,31]·10⁻² | 6,16·10⁻² |
| Manchester, 4 dB | 1718 / 66 600 | 2,58·10⁻² | [2,46; 2,70]·10⁻² | 2,61·10⁻² |
| Manchester, 6 dB | 461 / 66 600 | 6,92·10⁻³ | [6,32; 7,58]·10⁻³ | 7,27·10⁻³ |
| Manchester, 8 dB | 233 / 192 600 | 1,21·10⁻³ | [1,06; 1,38]·10⁻³ | 1,05·10⁻³ |
| Manchester, 10 dB | 199 / 3 720 600 | 5,35·10⁻⁵ | [4,66; 6,15]·10⁻⁵ | 5,38·10⁻⁵ |

Teoría: QPSK Q(√(2Eb/N0)); Manchester Q(√(2 sin²β · Eb/N0)) con β = 60°, 1,25 dB a la derecha de BPSK. La teoría cae
dentro del intervalo en 11 de los 12 puntos; la excepción es Manchester a 8 dB, apenas afuera, que el Lab 3
repitió con un millón de bits (medido/teoría 0,99).

Otros resultados a 6 dB (dos bloques QPSK, 37 envíos del parche):

| Ensayo | Resultado |
|---|---|
| Muestreo corrido δ = ±1 muestra (T/8) | BER 6,1–6,6·10⁻³, más del doble; con δ = ±3 llega a 0,11 |
| Rotación de fase de 15° en QPSK | BER 1,13·10⁻² (teoría 1,16·10⁻²); la EVM convertida a Eb/N0 da 4,1 dB en vez de 6 |
| Receptor no acoplado | RRC α = 0,7: 2,95·10⁻³; rectangular: 6,13·10⁻³; sin filtro: 0,14 |
| MAP con P(0) = 0,9, 0 dB (fuente sintética) | ML 7,83·10⁻², MAP 3,93·10⁻²; con P(0) = 0,5 deciden igual |
| Fase del forward desde la portadora, 15° aplicados | estimada 15,07° ± 0,84°; BER 9,02·10⁻³ sin corregir, 6,94·10⁻³ corregida (ideal 6,92·10⁻³) |
| Parche completo a 10 dB | 1876 de 2067 envíos íntegros (0,908; teoría (1 − Pb)¹⁸⁰⁰ = 0,908) |
| 4 s de audio por el retorno | SNR del audio 10,2 dB a 6 dB, 23,6 dB a 8 dB, 48,7 dB a 10 dB, sin errores a 12 dB |

El requisito de 10 dB para el texto no garantiza cero errores: a 10 dB uno de cada diez envíos llega con algún bit
cambiado. Por eso el SDR agrega un CRC por trama y diseña con 3 dB de margen.

## Lo que tiene que agregar el SDR

Cada supuesto del Lab 3 se convierte en un bloque de `cda.sdr`:

| Supuesto | Bloque del SDR |
|---|---|
| Comienzo de los datos conocido | detección de trama con un preámbulo conocido |
| Osciladores iguales | estimación y corrección del desvío de frecuencia (CFO) |
| Muestreo en el pico | sincronismo de símbolo |
| Fase conocida | QPSK: lazo de Costas y preámbulo para la ambigüedad de 90°; Manchester: PLL sobre la portadora residual |
| Ganancia conocida | normalización de amplitud |
| Un bloque continuo en memoria | lectura de búferes de largo fijo y armado de tramas |
| Eb/N0 elegida | presupuesto de enlace y medida de Eb/N0 |

Con todo eso resuelto, lo medido acá es el límite: la diferencia entre la BER del SDR y estas curvas es la pérdida de
implementación.

## Uso

```python
from cda.recepcion import configurar_awgn, agregar_awgn, filtro_acoplado, filtrar_completo
from cda.recepcion import seleccionar_observaciones, demapear_qpsk, ReceptorManchester, pb_qpsk, wilson
```

`tests/test_recepcion.py` fija los conteos de la tabla (y las huellas de los bits y muestras de la IQ de entrada) sin
depender de los archivos del Lab 3 entregado.

## Referencias

- Proakis, J. G. y Salehi, M. (2008). *Digital Communications* (5.ª ed.). McGraw-Hill: umbral MAP (ecs. 4.2-31 y
  4.2-32), Pb de QPSK (ec. 4.3-13), error de fase (§5.2).
- Sklar, B. (2001). *Digital Communications* (2.ª ed.). Prentice Hall: filtro acoplado (ecs. 3.49–3.56), Pb de BPSK y
  QPSK (ecs. 4.79 y 4.101–4.102).
- Couch, L. W. (2013). *Digital and Analog Communication Systems* (8.ª ed.). Pearson: modulación con portadora
  residual (§5-9, ecs. 5-75a y 5-75b).
- Wilson, E. B. (1927). Probable inference, the law of succession, and statistical inference. *JASA*, 22(158);
  Brown, Cai y DasGupta (2001), *Statistical Science*, 16(2).
- CCSDS 211.1-B-4, *Proximity-1 Space Link Protocol — Physical Layer*, §3.3.5 (Bi-Phase-L con portadora residual).
