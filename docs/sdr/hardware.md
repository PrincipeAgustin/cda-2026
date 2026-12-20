# El Pluto+ en el banco

Lo que hay que saber para pasar de `crear_par("emu")` a `crear_par("hw")` con un ADALM-Pluto+ (clon con Ethernet,
AD9363). Todo lo de acá salió de ensayos con un solo equipo que transmite y recibe a la vez.

## Conexión

- El Pluto+ se accede por red con URIs `ip:<IP>`. Por USB (RNDIS) la IP por defecto es `192.168.2.1`; por Ethernet,
  la que tenga configurada el equipo.
- Variables de entorno que lee `cda.sdr.pluto`:

  | Variable | Por defecto | Uso |
  |---|---|---|
  | `PLUTO_TX_URI` | `ip:192.168.2.1` | Pluto que transmite |
  | `PLUTO_RX_URI` | igual a `PLUTO_TX_URI` | Pluto que recibe |
  | `PLUTO_MODO` | `auto` | `auto`, `1r1t` o `2r2t` (ver abajo) |

  Con las dos URIs iguales, `crear_par("hw")` abre un solo objeto y lo usa para TX y RX.
- Verificar que responde: `docker/sdr.sh iio_info -u ip:192.168.2.1`. Tiene que listar `ad9361-phy`,
  `cf-ad9361-lpc` (RX) y `cf-ad9361-dds-core-lpc` (TX).

## libiio en un contenedor

El modo hardware necesita la biblioteca C libiio 0.26 (API v0) y `pyadi-iio < 1`. No se instala en el host: va en
`docker/` (Fedora 44 con libiio, `iio_info` y uv).

```bash
docker/sdr.sh                                              # shell en el contenedor
docker/sdr.sh iio_info -u ip:192.168.2.1
docker/sdr.sh uv run --extra hw python -c "import adi; print(adi.__version__)"
docker/sdr.sh uv run --extra hw cda-aire ebn0 --modo hw
```

`sdr.sh` monta el repo en `/work` (los cambios de código se ven sin reconstruir), usa la red del host, corre con tu
usuario (lo que escribe en `salidas/` no queda de root) y pasa `PLUTO_*` si están definidas. Las dependencias de
Python del contenedor van en volúmenes propios (`cda-sdr-venv`, `cda-sdr-uv-cache`), separadas del `.venv` del host.
`SDR_REBUILD=1` reconstruye la imagen. El emulador y los tests corren en el host como siempre.

## Rarezas del clon

**1R1T, no 2R2T.** En 2R2T `adi.Pluto` no transmite el buffer, y con `adi.ad9361` en el canal 0 el DMA de TX salía en
≈ 60 % de las cargas, al azar. En 1R1T salió 10/10. Para cambiar el modo, por SSH en el Pluto:

```bash
fw_setenv mode 1r1t
reboot          # explícito: un reboot en segundo plano no reinició; verificar con uptime
```

Se revierte con `fw_setenv mode 2r2t`. `PLUTO_MODO=auto` detecta el modo contando los canales de `cf-ad9361-lpc`
(2 = 1R1T, 4 = 2R2T); no sirve contar los del TX, porque la FPGA del clon siempre expone 12. En 2R2T `crear_par` usa
`adi.ad9361` con solo el canal 0 y TX2 al mínimo, pero en este clon no es confiable.

**El puerto RX hay que escribirlo.** El equipo informa `rf_port_select = A_BALANCED` pero no enruta la entrada hasta
que alguien escribe ese mismo valor: sin escribirlo, un tono de TX1 queda 4–8 dB sobre el piso con cualquier ganancia
de RX (faltan ≈ 50 dB). No persiste entre procesos. `configurar` lo escribe siempre; `B_BALANCED` lo rechaza el driver.
El emulador reproduce la falla (`puerto_rx_sin_enrutar=True`). Chequeo: con un tono encendido el RX tiene que verlo
≥ 30 dB sobre el piso de la FFT.

**Tono DDS que queda de antes.** El DDS interno puede quedar configurado de una prueba anterior (escala distinta de
cero) e irradiar aunque no haya buffer cargado. Si cae cerca del offset de prueba, parece que el buffer sale cuando no
sale. `configurar` pone en cero las escalas de todos los tonos DDS. Para distinguir el buffer DMA de un tono viejo,
probar con una frecuencia que el DDS nunca haya usado (por ejemplo +250 kHz).

**Mismo cristal para TX y RX.** Con un solo Pluto el CFO es ≈ 0 y la corrección de frecuencia no se ejercita sola.
Para probarla se corre a mano el LO de RX (`sdr.rx_lo += 1000`); el CFO estimado sale con signo opuesto. El ppm
absoluto solo se mide con un analizador de espectro (el banco dio −2,46 ppm contra la referencia del analizador).

**fs mínima.** Sin FIR de interpolación el AD9363 no baja de 2,083 MSps. Por eso Manchester usa L = 40 (2,56 MSps).
`verificar_fs` avisa si una configuración queda debajo.

## Apagado seguro del TX

El buffer de TX es cíclico: si el proceso se corta, el Pluto sigue irradiando. `docker stop` manda SIGTERM y Python
termina sin correr los `finally`. Por eso:

- `sigterm_como_salida()` convierte SIGTERM en `SystemExit` mientras dura la transmisión.
- `tx_seguro(sdr_tx)` destruye el buffer al salir y, si se sale por excepción o señal, deja la ganancia de TX en el
  mínimo (−89,75 dB). `Enlace.enviar`, `ensayo_ber`, `medir_ppm` y `medir_ebn0` ya lo usan; `cda-aire` deja además el
  TX al mínimo al terminar.
- A mano, dentro del contenedor:

  ```bash
  docker/sdr.sh iio_attr -u ip:192.168.2.1 -o -c ad9361-phy voltage0 hardwaregain -89.75
  ```

## Niveles de referencia

Antenas de fábrica (824–960 MHz) en TX1 y RX1 a 15 cm, 915 MHz: con TX −10 dB y RX 60 dB el pico del ADC queda cerca
de −10 a −15 dBFS. A TX −5 dB Manchester empieza a saturar y a TX 0 dB QPSK satura el 39 % de las muestras. Con las
antenas tan cerca es campo cercano (15 cm < λ = 33 cm): `perdida_espacio_libre` da 15,2 dB, pero la pérdida
equivalente medida es ≈ 68 dB e incluye la potencia real del TX, la desadaptación de las antenas y el acople por la
placa, que por aire no se separan.
