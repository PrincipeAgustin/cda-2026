#!/usr/bin/env bash
# Corre un comando del proyecto dentro del contenedor con libiio 0.26 (modo hardware de cda.sdr).
#
#   docker/sdr.sh                                              # shell
#   docker/sdr.sh iio_info -u ip:192.168.2.1                   # verificar un Pluto+
#   docker/sdr.sh uv run --extra hw python -c "import adi"     # cualquier comando
#   docker/sdr.sh uv run --extra hw cda-aire ebn0 --modo hw
#
# - Monta el repo en /work: los cambios de código se ven sin reconstruir la imagen.
# - Red del host: los Pluto+ van por Ethernet (o USB-Ethernet) con URIs ip:<IP>.
# - Pasa PLUTO_TX_URI, PLUTO_RX_URI y PLUTO_MODO si están definidas en el host.
# - Corre con el UID/GID del usuario: lo que escriba en el repo (salidas/) no queda de root.
# - Volúmenes cda-sdr-venv y cda-sdr-uv-cache: dependencias de Python del contenedor, separadas
#   del .venv del host. `docker volume rm cda-sdr-venv cda-sdr-uv-cache` las borra.
# - SDR_REBUILD=1 fuerza reconstruir la imagen.
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
imagen="cda-sdr:libiio-0.26"

if [[ "${SDR_REBUILD:-0}" == 1 ]] || ! docker image inspect "$imagen" >/dev/null 2>&1; then
    docker build -t "$imagen" "$raiz/docker"
fi

tty=()
[[ -t 0 && -t 1 ]] && tty=(-it)

entorno=()
for v in PLUTO_TX_URI PLUTO_RX_URI PLUTO_MODO; do
    [[ -n "${!v:-}" ]] && entorno+=(-e "$v")
done

exec docker run --rm "${tty[@]}" "${entorno[@]}" \
    --network host \
    --user "$(id -u):$(id -g)" \
    -v "$raiz":/work \
    -v cda-sdr-venv:/opt/venv \
    -v cda-sdr-uv-cache:/opt/uv-cache \
    -w /work \
    "$imagen" "${@:-bash}"
