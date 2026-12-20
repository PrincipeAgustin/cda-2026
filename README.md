# CDA 2026: enlace digital rover ⇄ orbitador

Trabajo práctico de Comunicación Digital Avanzada (Ingeniería en Telecomunicaciones, FI-UNRC, 2026), de Agustín
Principe y Luciano Somaré Giordanino.

Un rover en Marte manda al orbitador el audio del vuelo de Ingenuity, y el orbitador le manda al rover un parche de su
configuración de navegación. Los tres laboratorios de la materia diseñan ese enlace por etapas, siguiendo como
referencia CCSDS Proximity-1 y el Mars Relay Network Handbook. Al final se lo implementa con un PlutoSDR.

```text
             Lab 1               Lab 2                    canal                Lab 3                 SDR
audio  ──▶ muestreo, ley μ ──▶ QPSK + RRC ─────┐                    ┌──▶ filtro acoplado ──▶ sincronismo ──▶ audio
texto  ──▶ ASCII          ──▶ Manchester + β ──┴──▶ eco, AWGN, ────┴──▶ muestreo, ML/MAP ──▶ trama, CRC  ──▶ texto
           aleatorizador                            Pluto+ real
```

| Etapa | Qué resuelve | Documento | Notebook | Código |
|---|---|---|---|---|
| Lab 1: fuente | audio y texto → bits balanceados (16 kHz, ley μ = 9, 16 bits, CCSDS-255) | [docs/01-fuente.md](docs/01-fuente.md) | [01_fuente](notebooks/01_fuente.ipynb) | [`cda.fuente`](src/cda/fuente) |
| Lab 2: modulación | bits → IQ: QPSK Gray a 2,048 Mbit/s y Manchester con portadora residual a 32 kbit/s, pulso RRC, canal selectivo | [docs/02-modulacion.md](docs/02-modulacion.md) | [02_modulacion](notebooks/02_modulacion.ipynb) | [`cda.modulacion`](src/cda/modulacion) |
| Lab 3: recepción | AWGN, filtro acoplado, detección ML/MAP, BER contra la teoría, con sincronismo conocido | [docs/03-recepcion.md](docs/03-recepcion.md) | [03_recepcion](notebooks/03_recepcion.ipynb) | [`cda.recepcion`](src/cda/recepcion) |
| SDR | trama, detección, CFO, timing, Costas, capa de enlace; emulador y Pluto+ real | [docs/04-sdr.md](docs/04-sdr.md) | [04_sdr](notebooks/04_sdr.ipynb) | [`cda.sdr`](src/cda/sdr) |

Cada etapa usa solo lo que dejó la anterior: los bits que salen de `cda.fuente` son los que modula
`cda.modulacion`, recibe `cda.recepcion` y transmite `cda.sdr`. Los tests fijan las cifras de cada laboratorio
(huellas de los bits del Lab 1, IQ del Lab 2, conteos de errores del Lab 3), así que un cambio que las altere se nota.

## Instalación

Hace falta [uv](https://docs.astral.sh/uv/). Él instala Python y todas las dependencias:

```bash
git clone https://github.com/PrincipeAgustin/cda-2026.git
```

```bash
cd cda-2026 && uv sync
```

```bash
uv run pytest
```

Los notebooks ya están ejecutados y se pueden leer en GitHub sin correr nada. Para abrirlos:

```bash
uv run jupyter lab notebooks/
```

## El emulador del PlutoSDR

[`packages/pluto-emu`](packages/pluto-emu) es un paquete aparte, que solo depende de numpy: imita el subconjunto de
`adi.Pluto` que usa una cadena DSP y modela el equipo en unidades físicas (potencia de TX, pérdida, figura de ruido,
ganancias, ADC de 12 bits, desvíos de reloj). Sirve para desarrollar un receptor sin el equipo y pasar al Pluto real
cambiando una sola línea. Se instala solo, sin el resto del repositorio:

```bash
uv add "pluto-emu @ git+https://github.com/PrincipeAgustin/cda-2026.git#subdirectory=packages/pluto-emu"
```

Su [README](packages/pluto-emu/README.md) explica el modelo, el perfil calibrado con un Pluto+ y sus límites.

## El enlace SDR

```bash
uv run cda-validar --rapido
```

```bash
uv run cda-aire recuperar --modo emu --fuente texto
```

`cda-validar` verifica en el emulador presupuesto de enlace, tolerancia a CFO, BER contra la teoría y falsas
alarmas. `cda-aire` manda el texto o el audio por el enlace y los recupera. Con `--modo hw` usa un Pluto+ real: eso
necesita libiio 0.26, que viene en el contenedor de [`docker/`](docker), y la configuración de
[docs/sdr/hardware.md](docs/sdr/hardware.md). Antes de un ensayo de banco conviene repasar
[docs/sdr/checklist-banco.md](docs/sdr/checklist-banco.md).

## Presentación

[`presentacion/`](presentacion) tiene el recorrido 3D en HTML que se usó en la defensa final: la cadena completa como
bloques, con símbolos que viajan entre ellos y un receptor que se simula en vivo, más el recorrido paso a paso del
enlace SDR. Se abre en el navegador sin instalar nada; su [README](presentacion/README.md) explica cómo y cómo
modificarlo con Claude Code.

## Estructura

```text
src/cda/            biblioteca: fuente, modulacion, recepcion, sdr
packages/pluto-emu/ emulador del PlutoSDR (paquete independiente)
notebooks/          un estudio por etapa, ejecutado
docs/               decisiones y resultados de cada etapa
datos/              audio de Ingenuity y archivos de configuración
tests/              pruebas de la biblioteca
docker/             contenedor con libiio para el modo hardware
presentacion/       recorrido 3D de la defensa
```

## Licencia

Código bajo [MIT](LICENSE). Documentación, notebooks y presentación bajo [CC BY 4.0](LICENSE-DOCS). El audio de
Ingenuity es de NASA/JPL-Caltech y se usa con fines educativos y con crédito, según las pautas de NASA. Las guías de
la cátedra y las normas CCSDS no se incluyen: se citan y se resumen en `docs/`.
