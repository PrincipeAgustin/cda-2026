# Simulador contra capturas reales

## Puntos dentro de la tolerancia

| Familia | Módem | Métrica | sim dentro de ± tol | sim-medido dentro de ± tol |
|---|---|---|---|---|
| barrido_s1 | qpsk | Eb/N0 EVM (± 2 dB) | 1/7 | 7/7 |
| barrido_s1 | qpsk | Eb/N0 pot. (± 2 dB) | 0/7 | 7/7 |
| barrido_s1 | qpsk | piso GAP (± 1 dB) | 0/16 | 11/16 |
| barrido_s1 | man | Eb/N0 EVM (± 2 dB) | 0/10 | 4/10 |
| barrido_s1 | man | Eb/N0 pot. (± 2 dB) | 0/10 | 9/10 |
| analizador, 1.ª pasada | qpsk | Eb/N0 EVM (± 2 dB) | 0/8 | 7/8 |
| analizador, 1.ª pasada | qpsk | Eb/N0 pot. (± 2 dB) | 2/8 | 2/8 |
| analizador, 1.ª pasada | qpsk | piso GAP (± 1 dB) | 0/8 | 1/8 |
| analizador, 1.ª pasada | man | Eb/N0 EVM (± 2 dB) | 0/11 | 1/11 |
| analizador, 1.ª pasada | man | Eb/N0 pot. (± 2 dB) | 0/11 | 0/11 |
| analizador, repeticiones | qpsk | Eb/N0 EVM (± 2 dB) | 0/6 | 6/6 |
| analizador, repeticiones | qpsk | Eb/N0 pot. (± 2 dB) | 0/6 | 0/6 |
| analizador, repeticiones | qpsk | piso GAP (± 1 dB) | 0/6 | 0/6 |
| analizador, repeticiones | man | Eb/N0 EVM (± 2 dB) | 0/6 | 0/6 |
| analizador, repeticiones | man | Eb/N0 pot. (± 2 dB) | 0/6 | 0/6 |

## Detalle

Columnas: real, y cada modo del simulador. Eb/N0 en dB; piso de ruido en dBFS (10·log10(P/2048²)). `—`: no aplica o sin detecciones. El piso del GAP solo existe en QPSK.

| Captura | Modem | Punto | EVM real | pot. real | EVM sim | pot. sim | EVM sim-medido | pot. sim-medido | det. real | det. sim | det. sim-medido |
|---|---|---|---|---|---|---|---|---|---|---|---|
| barrido_s1_ganancia_qpsk_a | qpsk | TX -80 | — | -0.8 | — | -6.0 | — | -23.9 | 0/50 | 0/20 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -75 | — | 0.2 | -0.7 | -0.9 | — | -21.3 | 0/50 | 1/20 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -70 | — | 2.0 | 4.0 | 4.1 | — | -19.3 | 0/50 | 20/20 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -65 | — | -0.3 | 8.8 | 9.1 | — | -19.6 | 0/50 | 20/20 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -60 | — | -0.1 | 13.8 | 14.1 | — | -12.6 | 0/50 | 20/20 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -55 | — | 1.6 | 18.3 | 19.1 | — | -6.2 | 0/50 | 20/20 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -50 | -0.8 | 1.9 | 20.1 | 24.1 | 0.6 | -1.1 | 4/50 | 20/20 | 1/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -45 | 2.8 | 5.7 | 21.4 | 29.1 | 4.0 | 3.9 | 41/50 | 20/20 | 19/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -40 | 7.5 | 9.5 | 25.2 | 34.1 | 8.1 | 8.9 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -35 | 11.8 | 14.4 | 27.3 | 39.1 | 12.3 | 13.9 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -30 | 14.4 | 18.8 | 16.2 | 43.2 | 15.5 | 18.9 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -25 | 16.6 | 24.1 | 12.1 | 44.6 | 16.6 | 23.9 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -20 | 17.3 | 29.0 | 10.8 | 45.2 | 17.5 | 28.9 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -15 | 17.6 | 33.5 | 9.7 | 45.5 | 18.3 | 33.9 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -10 | 17.5 | 38.2 | 9.3 | 45.7 | 18.1 | 38.9 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -5 | 18.1 | 43.0 | 8.8 | 45.9 | 18.0 | 43.9 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -80 | — | — | 10.4 | 10.5 | — | -9.1 | 0/50 | 20/20 | 0/20 |
| barrido_s1_ganancia_man_a | man | TX -75 | — | — | 15.4 | 15.5 | — | -6.8 | 0/50 | 20/20 | 0/20 |
| barrido_s1_ganancia_man_a | man | TX -70 | — | — | 20.3 | 20.5 | -1.2 | -3.4 | 0/50 | 20/20 | 2/20 |
| barrido_s1_ganancia_man_a | man | TX -65 | 2.0 | — | 25.0 | 25.5 | 2.2 | 1.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -60 | 4.5 | — | 29.3 | 30.5 | 6.2 | 6.3 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -55 | 8.4 | — | 32.3 | 35.5 | 11.1 | 11.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -50 | 12.4 | 11.4 | 33.6 | 40.5 | 16.0 | 16.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -45 | 18.3 | 20.3 | 34.5 | 45.5 | 21.0 | 21.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -40 | 27.2 | 25.7 | 34.3 | 50.5 | 25.4 | 26.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -35 | 31.4 | 31.8 | 34.2 | 55.5 | 29.4 | 31.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -30 | 35.0 | 36.1 | 28.0 | 60.0 | 32.6 | 36.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -25 | 32.2 | 41.2 | 14.1 | 62.2 | 34.0 | 41.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -20 | 37.5 | 46.1 | 11.5 | 63.1 | 34.4 | 46.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -15 | 35.5 | 50.9 | 11.0 | 63.5 | 35.2 | 51.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -10 | 36.7 | 55.4 | 10.9 | 63.7 | 34.6 | 56.2 | 50/50 | 20/20 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -5 | 37.4 | 59.4 | 10.9 | 63.8 | 26.0 | 60.6 | 50/50 | 20/20 | 20/20 |
| analizador_qpsk_tx-35_bo0 | qpsk | TX -35 backoff 0 | 10.4 | 13.4 | 23.8 | 39.1 | 12.3 | 13.9 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-20_bo0 | qpsk | TX -20 backoff 0 | 19.2 | 35.0 | 10.6 | 45.2 | 17.5 | 28.9 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-15_bo0 | qpsk | TX -15 backoff 0 | 19.6 | 37.4 | 9.8 | 45.5 | 17.8 | 33.9 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 20.0 | 42.3 | 9.1 | 45.7 | 17.9 | 38.9 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-5_bo0 | qpsk | TX -5 backoff 0 | 19.5 | 46.4 | 8.5 | 45.9 | 18.0 | 43.9 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx0_bo0 | qpsk | TX 0 backoff 0 | 14.5 | 46.7 | 8.4 | 46.1 | 16.2 | 47.3 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo-3 | qpsk | TX -10 backoff -3 | 19.5 | 39.9 | 9.5 | 45.6 | 17.9 | 35.9 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo-6 | qpsk | TX -10 backoff -6 | 19.5 | 35.1 | 9.9 | 45.4 | 17.8 | 32.9 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 33.1 | 44.3 | 10.9 | 63.7 | 34.6 | 56.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo-3 | man | TX -10 backoff -3 | 32.2 | 42.4 | 10.9 | 63.6 | 34.6 | 53.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo-6 | man | TX -10 backoff -6 | 28.7 | 41.4 | 11.1 | 63.4 | 34.5 | 50.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-20_bo0 | man | TX -20 backoff 0 | 27.1 | 36.1 | 11.5 | 63.1 | 34.3 | 46.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx0_bo0 | man | TX 0 backoff 0 | 25.1 | 51.1 | 10.8 | 63.9 | 13.7 | 62.6 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-5_bo0 | man | TX -5 backoff 0 | 31.3 | 49.7 | 10.9 | 63.8 | 25.9 | 60.6 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 31.9 | 43.6 | 10.9 | 63.7 | 34.6 | 56.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-15_bo0 | man | TX -15 backoff 0 | 29.0 | 38.6 | 11.0 | 63.5 | 34.5 | 51.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-20_bo0 | man | TX -20 backoff 0 | 24.1 | 33.3 | 11.5 | 63.1 | 34.3 | 46.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo-3 | man | TX -10 backoff -3 | 29.8 | 41.1 | 10.9 | 63.6 | 34.6 | 53.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo-6 | man | TX -10 backoff -6 | 28.2 | 40.6 | 11.1 | 63.4 | 34.5 | 50.2 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 19.6 | 34.2 | 9.1 | 45.7 | 17.9 | 38.9 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 30.4 | 45.7 | 10.9 | 63.7 | 34.1 | 56.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 25.9 | 47.5 | 10.9 | 63.7 | 34.1 | 56.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 29.9 | 47.5 | 10.9 | 63.7 | 34.1 | 56.2 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 31.1 | 49.0 | 10.9 | 63.7 | 34.1 | 56.2 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 18.1 | 34.2 | 9.1 | 45.7 | 17.9 | 38.9 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 18.3 | 32.4 | 9.1 | 45.7 | 17.9 | 38.9 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 17.2 | 31.7 | 9.1 | 45.7 | 17.9 | 38.9 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 23.9 | 45.9 | 10.9 | 63.7 | 34.1 | 56.2 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 18.0 | 33.7 | 9.1 | 45.7 | 17.9 | 38.9 | 1/1 | 20/20 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 27.9 | 49.1 | 10.9 | 63.7 | 34.1 | 56.2 | 1/1 | 20/20 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 18.0 | 33.1 | 9.1 | 45.7 | 17.9 | 38.9 | 1/1 | 20/20 | 20/20 |

## Piso de ruido

| Captura | Punto | TX off real | GAP real | TX off sim | GAP sim | TX off sim-medido | GAP sim-medido |
|---|---|---|---|---|---|---|---|
| falsas_qpsk_915_1 | TX apagado | -40.34 | — | -36.84 | — | -40.36 | — |
| falsas_man_915_1 | TX apagado | -42.20 | — | -41.89 | — | -42.21 | — |
| barrido_s1_ganancia_qpsk_a | TX -80 | — | -40.06 | — | -36.95 | — | -40.64 |
| barrido_s1_ganancia_qpsk_a | TX -75 | — | -40.08 | — | -36.90 | — | -40.64 |
| barrido_s1_ganancia_qpsk_a | TX -70 | — | -39.43 | — | -36.93 | — | -40.63 |
| barrido_s1_ganancia_qpsk_a | TX -65 | — | -39.94 | — | -36.89 | — | -40.65 |
| barrido_s1_ganancia_qpsk_a | TX -60 | — | -40.00 | — | -36.86 | — | -40.61 |
| barrido_s1_ganancia_qpsk_a | TX -55 | — | -39.49 | — | -36.74 | — | -40.50 |
| barrido_s1_ganancia_qpsk_a | TX -50 | — | -39.78 | — | -36.49 | — | -40.43 |
| barrido_s1_ganancia_qpsk_a | TX -45 | — | -39.74 | — | -35.46 | — | -40.42 |
| barrido_s1_ganancia_qpsk_a | TX -40 | — | -39.61 | — | -33.13 | — | -40.36 |
| barrido_s1_ganancia_qpsk_a | TX -35 | — | -39.57 | — | -29.44 | — | -40.33 |
| barrido_s1_ganancia_qpsk_a | TX -30 | — | -39.27 | — | -25.42 | — | -40.20 |
| barrido_s1_ganancia_qpsk_a | TX -25 | — | -39.15 | — | -20.41 | — | -39.59 |
| barrido_s1_ganancia_qpsk_a | TX -20 | — | -38.08 | — | -15.55 | — | -38.20 |
| barrido_s1_ganancia_qpsk_a | TX -15 | — | -36.70 | — | -10.79 | — | -35.51 |
| barrido_s1_ganancia_qpsk_a | TX -10 | — | -33.61 | — | -6.09 | — | -31.65 |
| barrido_s1_ganancia_qpsk_a | TX -5 | — | -29.79 | — | -1.90 | — | -27.08 |
| analizador_qpsk_tx-35_bo0 | TX -35 backoff 0 | — | -39.30 | — | -29.67 | — | -40.35 |
| analizador_qpsk_tx-20_bo0 | TX -20 backoff 0 | — | -36.17 | — | -15.78 | — | -38.24 |
| analizador_qpsk_tx-15_bo0 | TX -15 backoff 0 | — | -34.21 | — | -10.83 | — | -35.56 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -30.16 | — | -5.92 | — | -31.65 |
| analizador_qpsk_tx-5_bo0 | TX -5 backoff 0 | — | -25.83 | — | -1.89 | — | -27.07 |
| analizador_qpsk_tx0_bo0 | TX 0 backoff 0 | — | -25.36 | — | 0.49 | — | -23.35 |
| analizador_qpsk_tx-10_bo-3 | TX -10 backoff -3 | — | -32.82 | — | -8.84 | — | -34.12 |
| analizador_qpsk_tx-10_bo-6 | TX -10 backoff -6 | — | -36.11 | — | -11.83 | — | -36.21 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -35.74 | — | -5.92 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -36.27 | — | -5.92 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -37.15 | — | -5.92 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -37.81 | — | -5.92 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -36.53 | — | -5.92 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -36.43 | — | -5.92 | — | -31.65 |
