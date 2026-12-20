"""Lab 1: aleatorizador, cuantización, texto, métricas y la cadena completa."""

from __future__ import annotations

import hashlib
import math
import wave

import numpy as np
import pytest

from cda import datos
from cda.fuente import (Cuantizador, aleatorizar, analizar_configuracion, aplicar_parche, audio_a_bits,
                        bits_a_audio, bits_a_indices, bits_a_texto, bits_audio, bits_texto, cuantizar,
                        estadisticas, estadisticas_bits, fidelidad, indices_a_bits, leer_configuracion,
                        leer_wav, reconstruir, remuestrear, secuencia_pn, texto_a_bits)


def sha(bits: np.ndarray) -> str:
    return hashlib.sha256(np.asarray(bits, np.uint8).tobytes()).hexdigest()


# ------------------------------------------------------------ aleatorizador
@pytest.mark.parametrize("nombre, periodo", [("pn15", 15), ("ccsds255", 255)])
def test_periodo_maximo_y_estado_inicial_de_unos(nombre, periodo):
    s = secuencia_pn(nombre, 2 * periodo + 3)
    np.testing.assert_array_equal(s[:periodo], s[periodo:2 * periodo])
    np.testing.assert_array_equal(s[:(4 if nombre == "pn15" else 8)], 1)
    assert not any(np.array_equal(s[:periodo], np.roll(s[:periodo], k)) for k in range(1, periodo))


def test_primeros_40_bits_de_la_norma_ccsds():
    # CCSDS 211.2-B-3, §3.4.5.2.10, nota 1.
    assert "".join(map(str, secuencia_pn("ccsds255", 40))) == "1111111100111001100111100101101001101000"


def test_pn15_primer_periodo():
    assert "".join(map(str, secuencia_pn("pn15", 15))) == "111100010011010"


@pytest.mark.parametrize("secuencia", ["ninguna", "pn15", "ccsds255"])
@pytest.mark.parametrize("n", [0, 1, 15, 255, 256, 1000])
def test_aleatorizar_es_su_propia_inversa(secuencia, n):
    b = np.random.default_rng(1205).integers(0, 2, n, dtype=np.uint8)
    original = b.copy()
    y = aleatorizar(b, secuencia)
    assert y.dtype == np.uint8 and y.size == n and y is not b
    np.testing.assert_array_equal(aleatorizar(y, secuencia), b)
    np.testing.assert_array_equal(b, original)


@pytest.mark.parametrize("invalido", [np.array([[0, 1]]), np.array([-1, 0]), np.array([0, 2]),
                                      np.array([0.0, 1.0])])
def test_rechaza_lo_que_no_son_bits(invalido):
    with pytest.raises(ValueError, match="bits"):
        aleatorizar(invalido, "pn15")


# ------------------------------------------------------------ cuantización
def test_uniforme_niveles_conocidos_y_orden_msb():
    q = cuantizar(np.array([-1.0, -0.25, 0.25, 0.999]), 2)
    np.testing.assert_array_equal(q.indices, [0, 1, 2, 3])
    np.testing.assert_allclose(q.reconstruida, [-0.75, -0.25, 0.25, 0.75])
    np.testing.assert_array_equal(indices_a_bits(q.indices, 2), [0, 0, 0, 1, 1, 0, 1, 1])


@pytest.mark.parametrize("tipo", [Cuantizador.MU_BIPOLAR, Cuantizador.MU_UNIPOLAR])
def test_mu_cero_es_el_uniforme(tipo):
    x = np.linspace(-1, np.nextafter(1.0, 0.0), 1000)
    np.testing.assert_array_equal(cuantizar(x, 8, tipo, 0).indices, cuantizar(x, 8).indices)


@pytest.mark.parametrize("tipo", list(Cuantizador))
@pytest.mark.parametrize("bits, mu", [(16, 9), (8, 255), (4, 0), (3, 1)])
def test_reconstruir_desde_indices(tipo, bits, mu):
    x = np.random.default_rng(7).uniform(-1, 1, 5000)
    q = cuantizar(x, bits, tipo, mu)
    np.testing.assert_array_equal(reconstruir(q.indices, bits, tipo, mu), q.reconstruida)
    assert np.all(np.abs(q.reconstruida) <= 1)


@pytest.mark.parametrize("bits", [1, 2, 8, 16, 24])
def test_bits_a_indices_invierte_indices_a_bits(bits):
    idx = np.random.default_rng(bits).integers(0, 1 << bits, 257, dtype=np.uint32)
    np.testing.assert_array_equal(bits_a_indices(indices_a_bits(idx, bits), bits), idx)


def test_bits_a_indices_rechaza_palabras_incompletas():
    with pytest.raises(ValueError, match="múltiplo"):
        bits_a_indices(np.zeros(17, np.uint8), 16)


# ------------------------------------------------------------ métricas
def test_estadisticas_bits_separan_balance_de_estructura():
    m = estadisticas_bits(np.array([0, 1] * 4, np.uint8))
    assert m["p1"] == 0.5 and m["h1"] == 1 and m["h2"] < 1
    assert m["transiciones"] == 7 and m["racha_maxima"] == 1


def test_sqnr_infinita_sin_error():
    x = np.array([-0.5, 0.5])
    assert math.isinf(fidelidad(x, x.copy())["sqnr_db"])


# ------------------------------------------------------------ texto
def test_un_byte_por_caracter_msb_primero():
    c = analizar_configuracion(b"A=1\n")
    assert c.entradas == (("A", "1"),)
    np.testing.assert_array_equal(c.bits[:8], [0, 1, 0, 0, 0, 0, 0, 1])
    assert estadisticas(c)["bits"] == 32


@pytest.mark.parametrize("datos_", [b"A=1", b"A=1\r\n", b"a=1\n", b"A =1\n", b"A=\xc3\x91\n", b"A=1\nA=2\n"])
def test_rechaza_configuraciones_invalidas(datos_):
    with pytest.raises(ValueError):
        analizar_configuracion(datos_)


def test_el_parche_solo_agrega_claves():
    original = leer_configuracion(datos.CONFIGURACION)
    actualizada = aplicar_parche(original, leer_configuracion(datos.PARCHE))
    assert actualizada.datos == datos.CONFIGURACION_ACTUALIZADA.read_bytes()
    with pytest.raises(ValueError, match="redefine"):
        aplicar_parche(original, original)


# ------------------------------------------------------------ audio y cadena
def test_escala_pcm_fija(tmp_path):
    ruta = tmp_path / "corto.wav"
    with wave.open(str(ruta), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
        w.writeframes(np.array([-32768, 0, 16384, 32767], "<i2").tobytes())
    s = leer_wav(ruta)
    np.testing.assert_allclose(s.muestras, [-1, 0, 0.5, 32767 / 32768])
    assert remuestrear(s, 4000).fs_hz == 4000


def test_ida_y_vuelta_audio_y_texto():
    x = np.random.default_rng(3).uniform(-1, 1, 4000)
    np.testing.assert_array_equal(bits_a_audio(audio_a_bits(x)), cuantizar(x, 16, "mu_bipolar", 9).reconstruida)
    texto = b"A=1\nB=TRUE\n" + bytes(range(256))
    assert bits_a_texto(texto_a_bits(texto)) == texto


def test_bits_de_salida_del_lab_1():
    """Los bits que se entregaron al Lab 2, identificados por su SHA-256."""
    assert sha(bits_texto()) == "a627f59af98d3ff4c597c7e99982cf1b4b7a615b1b3a044042a23a8f7a045891"
    b = bits_audio()
    assert b.size == 38_412_784
    assert sha(b) == "8faf8126a3519a5b1e71ef527c83b982574fc984b25f07fb12adc926a16577d3"
