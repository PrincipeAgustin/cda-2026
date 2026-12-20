# Entorno del modo hardware de cda.sdr: libiio 0.26 (API v0) sin instalar nada en el host.
#
# Solo trae el sistema: libiio, iio_info, Python y uv. Las dependencias de Python se instalan
# al primer uso en el volumen /opt/venv (ver sdr.sh), así la imagen no depende del pyproject y
# el contenedor no toca el .venv del host.
FROM fedora:44

RUN dnf install -y --setopt=install_weak_deps=False \
        libiio libiio-utils python3 \
    && dnf clean all

COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /uvx /usr/local/bin/

# Directorios para los volúmenes con permisos abiertos: Docker copia estos permisos al crear el
# volumen, y el contenedor corre con el UID del usuario del host.
RUN mkdir -m 1777 /opt/venv /opt/uv-cache

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_CACHE_DIR=/opt/uv-cache \
    UV_PYTHON_PREFERENCE=only-system \
    UV_FROZEN=1 \
    UV_LINK_MODE=copy \
    HOME=/tmp

WORKDIR /work
CMD ["bash"]
