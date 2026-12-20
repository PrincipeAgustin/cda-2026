# Simulador contra capturas reales

Columnas: real, y cada modo del simulador. Eb/N0 en dB; piso de ruido en dBFS (10·log10(P/2048²)). `—`: no aplica o sin detecciones. El piso del GAP solo existe en QPSK.

| Captura | Modem | Punto | EVM real | pot. real | EVM sim-medido | pot. sim-medido | det. real | det. sim-medido |
|---|---|---|---|---|---|---|---|---|
| barrido_s1_ganancia_qpsk_a | qpsk | TX -80 | — | -0.8 | — | -23.9 | 0/50 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -75 | — | 0.2 | — | -21.3 | 0/50 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -70 | — | 2.0 | — | -19.3 | 0/50 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -65 | — | -0.3 | — | -19.6 | 0/50 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -60 | — | -0.1 | — | -12.6 | 0/50 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -55 | — | 1.6 | — | -6.2 | 0/50 | 0/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -50 | -0.8 | 1.9 | 0.6 | -1.1 | 4/50 | 1/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -45 | 2.8 | 5.7 | 4.0 | 3.9 | 41/50 | 19/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -40 | 7.5 | 9.5 | 8.1 | 8.9 | 50/50 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -35 | 11.8 | 14.4 | 12.3 | 13.9 | 50/50 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -30 | 14.4 | 18.8 | 15.5 | 18.9 | 50/50 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -25 | 16.6 | 24.1 | 16.6 | 23.9 | 50/50 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -20 | 17.3 | 29.0 | 17.5 | 28.9 | 50/50 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -15 | 17.6 | 33.5 | 18.3 | 33.9 | 50/50 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -10 | 17.5 | 38.2 | 18.1 | 38.9 | 50/50 | 20/20 |
| barrido_s1_ganancia_qpsk_a | qpsk | TX -5 | 18.1 | 43.0 | 18.0 | 43.9 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -80 | — | — | — | -9.1 | 0/50 | 0/20 |
| barrido_s1_ganancia_man_a | man | TX -75 | — | — | — | -6.8 | 0/50 | 0/20 |
| barrido_s1_ganancia_man_a | man | TX -70 | — | — | -1.2 | -3.4 | 0/50 | 2/20 |
| barrido_s1_ganancia_man_a | man | TX -65 | 2.0 | — | 2.2 | 1.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -60 | 4.5 | — | 6.2 | 6.3 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -55 | 8.4 | — | 11.1 | 11.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -50 | 12.4 | 11.4 | 16.0 | 16.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -45 | 18.3 | 20.3 | 21.0 | 21.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -40 | 27.2 | 25.7 | 25.4 | 26.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -35 | 31.4 | 31.8 | 29.4 | 31.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -30 | 35.0 | 36.1 | 32.6 | 36.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -25 | 32.2 | 41.2 | 34.0 | 41.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -20 | 37.5 | 46.1 | 34.4 | 46.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -15 | 35.5 | 50.9 | 35.2 | 51.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -10 | 36.7 | 55.4 | 34.6 | 56.2 | 50/50 | 20/20 |
| barrido_s1_ganancia_man_a | man | TX -5 | 37.4 | 59.4 | 26.0 | 60.6 | 50/50 | 20/20 |
| analizador_qpsk_tx-35_bo0 | qpsk | TX -35 backoff 0 | 10.4 | 13.4 | 12.3 | 13.9 | 1/1 | 20/20 |
| analizador_qpsk_tx-20_bo0 | qpsk | TX -20 backoff 0 | 19.2 | 35.0 | 17.5 | 28.9 | 1/1 | 20/20 |
| analizador_qpsk_tx-15_bo0 | qpsk | TX -15 backoff 0 | 19.6 | 37.4 | 17.8 | 33.9 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 20.0 | 42.3 | 17.9 | 38.9 | 1/1 | 20/20 |
| analizador_qpsk_tx-5_bo0 | qpsk | TX -5 backoff 0 | 19.5 | 46.4 | 18.0 | 43.9 | 1/1 | 20/20 |
| analizador_qpsk_tx0_bo0 | qpsk | TX 0 backoff 0 | 14.5 | 46.7 | 16.2 | 47.3 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo-3 | qpsk | TX -10 backoff -3 | 19.5 | 39.9 | 17.9 | 35.9 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo-6 | qpsk | TX -10 backoff -6 | 19.5 | 35.1 | 17.8 | 32.9 | 1/1 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 33.1 | 44.3 | 34.6 | 56.2 | 1/1 | 20/20 |
| analizador_man_tx-10_bo-3 | man | TX -10 backoff -3 | 32.2 | 42.4 | 34.6 | 53.2 | 1/1 | 20/20 |
| analizador_man_tx-10_bo-6 | man | TX -10 backoff -6 | 28.7 | 41.4 | 34.5 | 50.2 | 1/1 | 20/20 |
| analizador_man_tx-20_bo0 | man | TX -20 backoff 0 | 27.1 | 36.1 | 34.3 | 46.2 | 1/1 | 20/20 |
| analizador_man_tx0_bo0 | man | TX 0 backoff 0 | 25.1 | 51.1 | 13.7 | 62.6 | 1/1 | 20/20 |
| analizador_man_tx-5_bo0 | man | TX -5 backoff 0 | 31.3 | 49.7 | 25.9 | 60.6 | 1/1 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 31.9 | 43.6 | 34.6 | 56.2 | 1/1 | 20/20 |
| analizador_man_tx-15_bo0 | man | TX -15 backoff 0 | 29.0 | 38.6 | 34.5 | 51.2 | 1/1 | 20/20 |
| analizador_man_tx-20_bo0 | man | TX -20 backoff 0 | 24.1 | 33.3 | 34.3 | 46.2 | 1/1 | 20/20 |
| analizador_man_tx-10_bo-3 | man | TX -10 backoff -3 | 29.8 | 41.1 | 34.6 | 53.2 | 1/1 | 20/20 |
| analizador_man_tx-10_bo-6 | man | TX -10 backoff -6 | 28.2 | 40.6 | 34.5 | 50.2 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 19.6 | 34.2 | 17.9 | 38.9 | 1/1 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 30.4 | 45.7 | 34.1 | 56.2 | 1/1 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 25.9 | 47.5 | 34.1 | 56.2 | 1/1 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 29.9 | 47.5 | 34.1 | 56.2 | 1/1 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 31.1 | 49.0 | 34.1 | 56.2 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 18.1 | 34.2 | 17.9 | 38.9 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 18.3 | 32.4 | 17.9 | 38.9 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 17.2 | 31.7 | 17.9 | 38.9 | 1/1 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 23.9 | 45.9 | 34.1 | 56.2 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 18.0 | 33.7 | 17.9 | 38.9 | 1/1 | 20/20 |
| analizador_man_tx-10_bo0 | man | TX -10 backoff 0 | 27.9 | 49.1 | 34.1 | 56.2 | 1/1 | 20/20 |
| analizador_qpsk_tx-10_bo0 | qpsk | TX -10 backoff 0 | 18.0 | 33.1 | 17.9 | 38.9 | 1/1 | 20/20 |

## Piso de ruido

| Captura | Punto | TX off real | GAP real | TX off sim-medido | GAP sim-medido |
|---|---|---|---|---|---|
| falsas_qpsk_915_1 | TX apagado | -40.34 | — | -40.36 | — |
| falsas_man_915_1 | TX apagado | -42.20 | — | -42.21 | — |
| barrido_s1_ganancia_qpsk_a | TX -80 | — | -40.06 | — | -40.64 |
| barrido_s1_ganancia_qpsk_a | TX -75 | — | -40.08 | — | -40.64 |
| barrido_s1_ganancia_qpsk_a | TX -70 | — | -39.43 | — | -40.63 |
| barrido_s1_ganancia_qpsk_a | TX -65 | — | -39.94 | — | -40.65 |
| barrido_s1_ganancia_qpsk_a | TX -60 | — | -40.00 | — | -40.61 |
| barrido_s1_ganancia_qpsk_a | TX -55 | — | -39.49 | — | -40.50 |
| barrido_s1_ganancia_qpsk_a | TX -50 | — | -39.78 | — | -40.43 |
| barrido_s1_ganancia_qpsk_a | TX -45 | — | -39.74 | — | -40.42 |
| barrido_s1_ganancia_qpsk_a | TX -40 | — | -39.61 | — | -40.36 |
| barrido_s1_ganancia_qpsk_a | TX -35 | — | -39.57 | — | -40.33 |
| barrido_s1_ganancia_qpsk_a | TX -30 | — | -39.27 | — | -40.20 |
| barrido_s1_ganancia_qpsk_a | TX -25 | — | -39.15 | — | -39.59 |
| barrido_s1_ganancia_qpsk_a | TX -20 | — | -38.08 | — | -38.20 |
| barrido_s1_ganancia_qpsk_a | TX -15 | — | -36.70 | — | -35.51 |
| barrido_s1_ganancia_qpsk_a | TX -10 | — | -33.61 | — | -31.65 |
| barrido_s1_ganancia_qpsk_a | TX -5 | — | -29.79 | — | -27.08 |
| analizador_qpsk_tx-35_bo0 | TX -35 backoff 0 | — | -39.30 | — | -40.35 |
| analizador_qpsk_tx-20_bo0 | TX -20 backoff 0 | — | -36.17 | — | -38.24 |
| analizador_qpsk_tx-15_bo0 | TX -15 backoff 0 | — | -34.21 | — | -35.56 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -30.16 | — | -31.65 |
| analizador_qpsk_tx-5_bo0 | TX -5 backoff 0 | — | -25.83 | — | -27.07 |
| analizador_qpsk_tx0_bo0 | TX 0 backoff 0 | — | -25.36 | — | -23.35 |
| analizador_qpsk_tx-10_bo-3 | TX -10 backoff -3 | — | -32.82 | — | -34.12 |
| analizador_qpsk_tx-10_bo-6 | TX -10 backoff -6 | — | -36.11 | — | -36.21 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -35.74 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -36.27 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -37.15 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -37.81 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -36.53 | — | -31.65 |
| analizador_qpsk_tx-10_bo0 | TX -10 backoff 0 | — | -36.43 | — | -31.65 |
