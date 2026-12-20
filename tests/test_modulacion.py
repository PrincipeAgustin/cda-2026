"""Pruebas de cda.modulacion (Lab 2).

Además de las pruebas unitarias, hay anclas de regresión contra lo que el Lab 2 entregó al Lab 3
(bits, pulso RRC, IQ QPSK del fragmento de audio e IQ Manchester del texto). Los valores se copiaron
de esos archivos; la biblioteca los reproduce con error de redondeo (las sumas de punto flotante no
son idénticas bit a bit), así que las IQ se comparan con tolerancia y los enteros con SHA-256.
"""

import hashlib

import numpy as np
import pytest

from cda.fuente import bits_audio, bits_texto
from cda.modulacion import (BETA_NOMINAL, L_FORWARD, P_CANAL, RB_FORWARD, aplicar_canal, b99, canal_discreto,
                            canal_respuesta, codificar_manchester, codificar_nrz, conformar, disenar_rrc,
                            espectro_rc, filtro_bordes, isi_residual, mapear_bpsk, mapear_qpsk,
                            normalizar_potencia, papr_db, psd, pulso_rc, pulso_rrc, tabla_qpsk, transmitir,
                            upfirdn)


def sha256(a):
    return hashlib.sha256(np.ascontiguousarray(a).tobytes()).hexdigest()


# --- mapeo -------------------------------------------------------------------------------------

def test_bpsk():
    assert np.array_equal(mapear_bpsk([0, 1, 1, 0]), [1, -1, -1, 1])


def test_qpsk_convencion_de_los_labs():
    # segundo bit -> signo de I, primero -> signo de Q; bit 0 -> +
    s = mapear_qpsk([0, 0, 0, 1, 1, 1, 1, 0]) * np.sqrt(2)
    assert np.allclose(s, [1 + 1j, -1 + 1j, -1 - 1j, 1 - 1j])


def test_tabla_qpsk_consistente_y_gray():
    puntos, etiquetas = tabla_qpsk()
    assert np.allclose(mapear_qpsk(etiquetas.ravel()), puntos)
    assert np.allclose(np.abs(puntos), 1)                                  # Es = 1
    for k in range(4):                                                     # vecinos difieren en un bit
        assert np.sum(etiquetas[k] != etiquetas[(k + 1) % 4]) == 1


def test_qpsk_longitud_impar():
    with pytest.raises(ValueError):
        mapear_qpsk([0, 1, 1])


def test_manchester_y_nrz():
    assert np.array_equal(codificar_manchester([1, 0]), [1, -1, -1, 1])
    assert np.array_equal(codificar_nrz([1, 0]), [1, -1])
    m = codificar_manchester(np.random.default_rng(0).integers(0, 2, 500))
    assert m.sum() == 0 and np.all(m.reshape(-1, 2).sum(axis=1) == 0)


# --- pulsos ------------------------------------------------------------------------------------

def test_rc_nyquist_y_limites():
    k = np.arange(-6, 7)
    for alpha in (0, 0.2, 0.35, 0.5):
        p = pulso_rc(k, alpha)
        assert p[6] == pytest.approx(1)
        assert np.allclose(np.delete(p, 6), 0, atol=1e-12)
    assert np.allclose(pulso_rc(np.linspace(-3, 3, 61), 0), np.sinc(np.linspace(-3, 3, 61)))
    # punto singular |u| = 1/(2 alpha): continuidad
    u = 1 / (2 * 0.35)
    assert pulso_rc([u], 0.35)[0] == pytest.approx(pulso_rc([u + 1e-7], 0.35)[0], abs=1e-6)


def test_espectro_rc():
    assert np.array_equal(espectro_rc([0, 0.49, 0.51], 0), [1, 1, 0])
    e = espectro_rc([0, 0.5, 0.675, 0.7], 0.35)
    assert np.allclose(e, [1, 0.5, 0, 0])
    nu = np.linspace(-1, 1, 2001)                     # suma de réplicas plana (Nyquist en frecuencia)
    s = espectro_rc(nu, 0.35) + espectro_rc(nu - 1, 0.35) + espectro_rc(nu + 1, 0.35)
    assert np.allclose(s[np.abs(nu) <= 0.5], 1)


def test_rrc_limites_singulares():
    alpha = 0.35
    assert pulso_rrc([0], alpha)[0] == pytest.approx(1 + alpha * (4 / np.pi - 1))
    u = 1 / (4 * alpha)
    assert pulso_rrc([u], alpha)[0] == pytest.approx(pulso_rrc([u + 1e-7], alpha)[0], abs=1e-6)
    assert np.allclose(pulso_rrc(np.linspace(-3, 3, 61), 0), np.sinc(np.linspace(-3, 3, 61)))


def test_rrc_disenado_energia_y_cascada():
    t, h = disenar_rrc(0.35, 6, 8)
    assert h.size == 49 and t[0] == -3 and t[-1] == 3
    assert np.sum(h ** 2) == pytest.approx(1)
    assert np.allclose(h, h[::-1])
    imax, isum = isi_residual(np.convolve(h, h[::-1]), 8)
    assert imax == pytest.approx(0.1033, abs=1e-3)                        # 0,10 % del informe
    assert isum < 1


@pytest.mark.parametrize("alpha,span,esperado", [(0.20, 6, 5.09), (0.50, 6, 1.27), (0.35, 4, 4.76),
                                                 (0.35, 10, 0.58), (0.20, 10, 0.40)])
def test_barrido_roll_off_span(alpha, span, esperado):
    _, h = disenar_rrc(alpha, span, 8)
    assert isi_residual(np.convolve(h, h[::-1]), 8)[0] == pytest.approx(esperado, abs=0.01)


def test_upfirdn_y_conformar():
    h = np.array([1.0, 2.0, 3.0])
    y = upfirdn(h, np.array([1.0, -1.0]), 4)
    assert y.size == (2 - 1) * 4 + 3
    assert np.array_equal(y, [1, 2, 3, 0, -1, -2, -3])
    _, hr = disenar_rrc(0.35, 6, 8)
    s = mapear_qpsk(np.random.default_rng(1).integers(0, 2, 200))
    x = conformar(s, hr, 8)
    mf = np.convolve(x, hr[::-1])
    assert np.allclose(mf[48::8][:s.size], s, atol=1e-2)                  # filtro acoplado recupera


def test_normalizar_potencia():
    x = 3 * np.ones(10, dtype=complex)
    y, g = normalizar_potencia(x, 2, 8)
    assert g == pytest.approx(1 / 3) and np.mean(np.abs(y[2:8]) ** 2) == pytest.approx(1)


# --- espectro ----------------------------------------------------------------------------------

def test_psd_parseval_y_b99():
    rng = np.random.default_rng(2)
    x = (rng.standard_normal(1 << 16) + 1j * rng.standard_normal(1 << 16)) / np.sqrt(2)
    f, p = psd(x, 1.0, nperseg=1024)
    assert np.all(np.diff(f) > 0)
    assert np.sum(p) * (f[1] - f[0]) == pytest.approx(1, rel=0.05)
    assert b99(f, p) == pytest.approx(0.99, abs=0.01)                     # ruido blanco: 99 % de fs
    tono = np.exp(2j * np.pi * 0.01 * np.arange(1 << 14))
    f, p = psd(tono, 1.0, nperseg=1024)
    assert b99(f, p) < 0.03


def test_papr():
    assert papr_db(np.exp(1j * np.linspace(0, 10, 100))) == pytest.approx(0, abs=1e-12)
    assert papr_db(np.array([1, 0, 0, 0])) == pytest.approx(10 * np.log10(4))


# --- canal -------------------------------------------------------------------------------------

def test_canal_respuesta():
    tau = P_CANAL["retardo_s"]
    assert abs(canal_respuesta(0)) == pytest.approx(1.2)
    assert abs(canal_respuesta(1 / (2 * tau))) == pytest.approx(0.8)


def test_canal_discreto():
    assert np.allclose(canal_discreto(16.384e6), [1, 0, 0, 0, 0.2])       # τ = 4 muestras en BPSK
    assert np.allclose(canal_discreto(8.192e6), [1, 0, 0.2])              # τ = 2 muestras en QPSK
    assert np.allclose(canal_discreto(1e6), [1.2])                        # redondea a 0: se suma
    h = canal_discreto(1e6, a1=0.5, fase=np.pi / 2, retardo_muestras=3)
    assert np.allclose(h, [1, 0, 0, 0.5j])
    with pytest.raises(ValueError):
        canal_discreto(1e6, retardo_muestras=-1)
    assert aplicar_canal(np.ones(5), [1, 0, 0.2]).size == 7


def test_isi_con_canal_del_informe():
    _, h = disenar_rrc(0.35, 6, 8)
    k0 = h.size - 1
    for n1, esperado in ((4, 11.078), (2, 4.845)):
        g = np.convolve(np.convolve(h, canal_discreto(1, retardo_muestras=n1).real), h[::-1])
        taps = g[k0 % 8::8]
        vec = np.delete(taps, k0 // 8)
        assert 100 * np.abs(vec).max() / g[k0] == pytest.approx(esperado, abs=0.01)


# --- forward Manchester -------------------------------------------------------------------------

def test_filtro_bordes():
    h = filtro_bordes()
    assert h.size == 49 and np.sum(h) == pytest.approx(1)


def test_transmitir_potencia_y_portadora():
    bits = bits_texto()
    r = transmitir(bits, filtro_bordes())
    ini, fin = r["nucleo"]
    nuc = r["iq"][ini:fin]
    assert r["muestras_bit"] == 2 * L_FORWARD
    assert (ini, fin) == (48, 2 * L_FORWARD * bits.size)
    assert np.mean(np.abs(nuc) ** 2) == pytest.approx(1)
    assert np.allclose(r["iq"].real[ini:fin], r["iq"].real[ini])          # portadora constante en el núcleo
    assert abs(nuc.mean()) ** 2 == pytest.approx(np.cos(np.radians(BETA_NOMINAL)) ** 2, abs=0.005)
    s = transmitir(bits, filtro_bordes(), beta_deg=90)["iq"]
    assert np.allclose(s.real, 0, atol=1e-12)                             # portadora suprimida


def test_transmitir_pocos_bits():
    with pytest.raises(ValueError):          # el núcleo sin transitorios quedaría vacío
        transmitir([1], filtro_bordes())


def test_transmitir_pulso_de_bit():
    bits = np.array([1, 0, 1, 1, 0, 0, 1, 0])
    r = transmitir(bits, filtro_bordes())
    p = L_FORWARD * filtro_bordes()
    assert np.allclose(r["pulso_bit"], np.r_[p, np.zeros(8)] - np.r_[np.zeros(8), p])
    esperado = np.zeros(r["x"].size)                                      # x = Σ ±pulso de bit
    for k, b in enumerate(bits):
        esperado[16 * k:16 * k + r["pulso_bit"].size] += (1 if b else -1) * r["pulso_bit"]
    assert np.allclose(r["x"], esperado) or np.allclose(r["x"], -esperado)
    imax, _ = isi_residual(np.convolve(r["pulso_bit"], r["pulso_bit"][::-1]), 2 * L_FORWARD)
    assert imax == pytest.approx(0.0727, abs=1e-3)                        # 0,07 % del informe
    retenido = np.convolve(np.ones(8), filtro_bordes())
    pb = np.r_[retenido, np.zeros(8)] - np.r_[np.zeros(8), retenido]
    assert isi_residual(np.convolve(pb, pb[::-1]), 16)[0] == pytest.approx(15.919, abs=1e-2)


def test_constantes_forward():
    assert (L_FORWARD, RB_FORWARD, BETA_NOMINAL) == (8, 32_000, 60.0)


# --- anclas de regresión contra la entrega del Lab 2 --------------------------------------------

@pytest.fixture(scope="module")
def bits_lab2():
    return bits_audio()[:65_536]


def test_ancla_bits_de_entrada(bits_lab2):
    assert sha256(bits_lab2.astype(np.uint8)) == "7fa03e8f11256242a863bdaa7de12e5ad4e791a120544673a32ab7f870d688cf"
    assert sha256(bits_texto().astype(np.uint8)) == \
        "a627f59af98d3ff4c597c7e99982cf1b4b7a615b1b3a044042a23a8f7a045891"


def test_ancla_pulso_rrc():
    _, h = disenar_rrc(0.35, 6, 8)
    esperado = [-0.0090016936282723, 0.02310904966427094, -0.04780079936600865, 0.07316001697160814,
                0.38747098511578115]
    assert np.allclose(h[[0, 6, 12, 18, 24]], esperado, rtol=0, atol=1e-15)
    assert np.sum(h) == pytest.approx(2.833249126624408, abs=1e-12)
    assert np.allclose(filtro_bordes()[[0, 12, 24]],
                       [-0.0031771627647149774, -0.016871371781894632, 0.13675852980052697], atol=1e-15)


def test_ancla_iq_audio_qpsk(bits_lab2):
    _, h = disenar_rrc(0.35, 6, 8)
    x = conformar(mapear_qpsk(bits_lab2), h, 8)
    x, g = normalizar_potencia(x, 48, x.size - 48)
    assert x.size == 262185
    assert g == pytest.approx(2.8284427326621597, rel=1e-12)
    esperado = {0: -0.01800348609685898 + 0.01800348609685898j, 24: 0.7374417185783386 - 0.8124507665634155j,
                48: 0.8557476997375488 + 0.8557476997375488j, 1000: 0.658137857913971 + 0.6911497116088867j,
                131072: 0.8557476997375488 - 0.7779414057731628j, 262184: 0.01800348609685898 + 0.01800348609685898j}
    for i, v in esperado.items():                                          # entregado en complex64
        assert x[i] == pytest.approx(v, abs=1e-6)
    assert np.linalg.norm(x) == pytest.approx(512.0019707037288, rel=1e-6)
    assert np.abs(x).max() == pytest.approx(1.5375342295916068, rel=1e-6)


def test_ancla_forward_manchester():
    r = transmitir(bits_texto(), filtro_bordes())
    assert sha256(r["mitades"].astype(np.int8)) == \
        "8e2b2949389248a1c3e73a5a6e18fc0ae02a44b61b8aeb73956ba00b826ed0c1"
    iq = r["iq"]
    assert iq.size == 28848
    esperado = {0: -0.0015910855972625754 - 0.02204672874919882j, 48: 0.5007881921986805 + 0.8059431364815677j,
                100: 0.5007881921986805 + 0j, 14400: 0.5007881921986805 + 0.8500365939799653j,
                28799: 0.5007881921986805 - 0.7273046691922055j, 28847: -0.0015910855972625754 + 0j}
    for i, v in esperado.items():
        assert iq[i] == pytest.approx(v, abs=1e-14)
    assert np.linalg.norm(iq) == pytest.approx(169.70718069416378, rel=1e-12)
    assert iq.sum() == pytest.approx(14422.699935321994, rel=1e-12)
    pb = r["pulso_bit"]
    assert np.allclose(pb[[0, 20, 28, 36, 56]],
                       [-0.02541730211771982, 0.7418761162684868, 0.0, -0.7418761162684868, 0.02541730211771982],
                       atol=1e-14)
