"""Lab 3: canal AWGN, filtro acoplado, muestreo, detección, desempeño y receptor Manchester.

La última sección fija los resultados del Lab 3 entregado (mismos bits, mismas semillas, mismo receptor). Los valores
están escritos acá para no depender de los archivos de aquella entrega. Los que dependen del ruido suponen el flujo de
``numpy.random.default_rng`` (PCG64) y ``standard_normal``, estable entre versiones de NumPy 2.
"""

from __future__ import annotations

import hashlib
import math

import numpy as np
import pytest

from cda.fuente import bits_audio, bits_texto
from cda.modulacion import (conformar, disenar_rrc, filtro_bordes, mapear_qpsk, normalizar_potencia, tabla_qpsk,
                            transmitir)
from cda.recepcion import (ReceptorManchester, agregar_awgn, analizar_pulso, configurar_awgn, demapear_bits,
                           demapear_qpsk, detectar_simbolos, ebn0_desde_evm_qpsk, ebn0_desde_snr, estimar_fase, evm,
                           filtrar_completo, filtro_acoplado, pb_antipodal_prior, pb_qpsk, pb_qpsk_fase, pb_teorica,
                           q, seleccionar_observaciones, snr_desde_ebn0, verificar_ruido, wilson)

RB, L = 2_048_000, 8
FS = RB / 2 * L
FS_F, RB_F = 512_000, 32_000


def sha(bits: np.ndarray) -> str:
    return hashlib.sha256(np.asarray(bits, np.uint8).tobytes()).hexdigest()


def qpsk_tx(bits):
    """Transmisor del Lab 2 para el audio: (x, g, p, núcleo)."""
    a = mapear_qpsk(bits)
    _, p = disenar_rrc(0.35, 6, L)
    nucleo = [len(p) - 1, (len(a) - 1) * L + 1]
    x, g = normalizar_potencia(conformar(a, p, L), *nucleo)
    return a, x, g, p, nucleo


def qpsk_rx(r, p, g, n, delta=0):
    z, _ = seleccionar_observaciones(filtrar_completo(r, filtro_acoplado(p)), len(p) - 1, L, n,
                                     desplazamiento=delta)
    return z / (g * np.vdot(p, p).real)


# ------------------------------------------------------------ filtro acoplado
def test_filtro_acoplado_invierte_y_conjuga():
    p = np.array([1 + 2j, 3 - 1j, -0.5j])
    np.testing.assert_array_equal(filtro_acoplado(p), [0.5j, 3 + 1j, 1 - 2j])


@pytest.mark.parametrize("malo", [np.array([]), np.zeros(4), np.array([1.0, np.nan]), np.ones((2, 2))])
def test_filtro_acoplado_rechaza_pulsos_invalidos(malo):
    with pytest.raises(ValueError):
        filtro_acoplado(malo)


def test_filtrar_completo_es_la_convolucion_completa():
    x, h = np.arange(5.0), np.array([1.0, -1.0, 2.0])
    y = filtrar_completo(x, h)
    assert y.size == x.size + h.size - 1
    np.testing.assert_allclose(y, np.convolve(x, h))


def test_cascada_rrc_es_nyquist_y_tiene_el_pico_en_el_centro():
    _, p = disenar_rrc(0.35, 6, L)
    ap = analizar_pulso(p, L)
    assert ap["centro"] == len(p) - 1 == int(np.argmax(ap["cascada"]))
    assert ap["energia"] == pytest.approx(1.0)
    assert ap["cascada"][ap["centro"]] == pytest.approx(ap["energia"])     # pico = energía del pulso
    assert ap["isi_max_fraccion"] < 2e-3                                    # solo el recorte del RRC
    assert ap["isi_suma_fraccion"] < 1e-2


def test_pulso_rectangular_de_un_periodo_no_tiene_isi():
    ap = analizar_pulso(np.ones(L), L)
    assert ap["isi_max_fraccion"] == 0.0


# ------------------------------------------------------------ muestreo
def test_seleccion_de_observaciones_e_indices():
    y = np.arange(100.0)
    z, idx = seleccionar_observaciones(y, 10, 8, 5, desplazamiento=-2)
    np.testing.assert_array_equal(idx, [8, 16, 24, 32, 40])
    np.testing.assert_array_equal(z, y[idx])


def test_seleccion_admite_hasta_la_ultima_muestra():
    _, idx = seleccionar_observaciones(np.zeros(41), 0, 8, 6)
    assert idx[-1] == 40


@pytest.mark.parametrize("args", [
    (0, 8, 7, 0),        # la última cae en 48 ≥ 41
    (2, 8, 1, -3),       # empieza antes de 0
    (0, 0, 3, 0),        # paso nulo
    (0, 8, 0, 0),        # cantidad nula
    (0.0, 8, 3, 0),      # índice no entero
    (True, 8, 3, 0),     # bool no vale como entero
])
def test_seleccion_falla_en_vez_de_recortar(args):
    ini, paso, cantidad, delta = args
    with pytest.raises(ValueError):
        seleccionar_observaciones(np.zeros(41), ini, paso, cantidad, desplazamiento=delta)


# ------------------------------------------------------------ detección
def test_ml_elige_el_punto_mas_cercano():
    c = np.array([-1.0, 1.0, 3.0]) + 0j
    est, ind = detectar_simbolos(np.array([-2.0, 0.2, 1.9, 2.1, 10.0]) + 0j, c)
    np.testing.assert_array_equal(ind, [0, 1, 1, 2, 2])
    np.testing.assert_array_equal(est, c[ind])


def test_empate_exacto_elige_el_primero_de_la_tabla():
    c = np.array([1, -1]) + 0j
    assert detectar_simbolos(np.array([0j]), c)[1][0] == 0
    assert detectar_simbolos(np.array([0j]), c[::-1])[1][0] == 0


def test_map_corre_el_umbral_hacia_el_simbolo_menos_probable():
    # BPSK ±1, sigma² = 0.5, P(+1) = 0.9: umbral t = sigma²/2 · ln(0.1/0.9) ≈ −0.549.
    c = np.array([1, -1]) + 0j
    pri = np.array([0.9, 0.1])
    t = 0.5 / 2 * math.log(0.1 / 0.9)
    z = np.array([t + 1e-6, t - 1e-6, -0.3]) + 0j
    _, ind = detectar_simbolos(z, c, probabilidades=pri, varianza_eje=0.5)
    np.testing.assert_array_equal(ind, [0, 1, 0])
    assert detectar_simbolos(np.array([-0.3 + 0j]), c)[1][0] == 1           # ML decide −1


def test_map_con_priors_iguales_es_ml_y_prior_nulo_nunca_se_elige():
    rng = np.random.default_rng(1)
    c, _ = tabla_qpsk()
    z = rng.standard_normal(500) + 1j * rng.standard_normal(500)
    _, ml = detectar_simbolos(z, c)
    _, mp = detectar_simbolos(z, c, probabilidades=np.full(4, 0.25), varianza_eje=0.3)
    np.testing.assert_array_equal(ml, mp)
    _, sin3 = detectar_simbolos(z, c, probabilidades=[0.4, 0.3, 0.3, 0.0], varianza_eje=0.3)
    assert 3 not in sin3


@pytest.mark.parametrize("kwargs", [dict(probabilidades=[0.5, 0.5, 0.1, 0.0], varianza_eje=1.0),
                                    dict(probabilidades=[0.25] * 4),
                                    dict(probabilidades=[0.25] * 4, varianza_eje=-1.0),
                                    dict(probabilidades=[0.5, 0.5])])
def test_map_valida_sus_parametros(kwargs):
    c, _ = tabla_qpsk()
    with pytest.raises(ValueError):
        detectar_simbolos(np.array([0.1 + 0.1j]), c, **kwargs)


def test_detectar_rechaza_constelaciones_y_observaciones_invalidas():
    with pytest.raises(ValueError):
        detectar_simbolos(np.array([0j]), np.array([1, 1]) + 0j)
    with pytest.raises(ValueError):
        detectar_simbolos(np.array([np.nan + 0j]), np.array([1, -1]) + 0j)


def test_demapear_bits_serializa_las_etiquetas():
    _, et = tabla_qpsk()
    np.testing.assert_array_equal(demapear_bits(np.array([0, 2, 3, 1]), et), [0, 0, 1, 1, 1, 0, 0, 1])
    with pytest.raises(ValueError):
        demapear_bits(np.array([4]), et)


def test_tabla_qpsk_es_coherente_con_el_mapeo():
    c, et = tabla_qpsk()
    np.testing.assert_allclose(mapear_qpsk(et.reshape(-1)), c)


def test_demapear_qpsk_es_ml_con_la_tabla_incluidos_los_empates():
    c, et = tabla_qpsk()
    rng = np.random.default_rng(2)
    z = rng.standard_normal(2000) + 1j * rng.standard_normal(2000)
    ejes = np.array([0, 1, -1, 1j, -1j, 0.5 + 0j, -0.5 + 0j, 0.5j, -0.5j])   # empates exactos
    z = np.r_[z, ejes]
    np.testing.assert_array_equal(demapear_qpsk(z), demapear_bits(detectar_simbolos(z, c)[1], et))


def test_ida_y_vuelta_sin_ruido_por_el_receptor_qpsk():
    bits = np.random.default_rng(3).integers(0, 2, 4000, dtype=np.uint8)
    a, x, g, p, _ = qpsk_tx(bits)
    z = qpsk_rx(x, p, g, a.size)
    np.testing.assert_array_equal(demapear_qpsk(z), bits)
    assert evm(z, a) < 5e-3


# ------------------------------------------------------------ AWGN
def test_varianza_del_ruido_segun_eb_n0_pedido():
    bits = np.random.default_rng(4).integers(0, 2, 20000, dtype=np.uint8)
    _, x, _, _, nucleo = qpsk_tx(bits)
    cfg = configurar_awgn(x, FS, RB, nucleo, 7.0)
    assert cfg["potencia_senal"] == pytest.approx(1.0)
    assert cfg["muestras_por_bit"] == 4.0
    assert cfg["varianza_compleja"] == pytest.approx(4.0 / 10**0.7)
    assert cfg["varianza_por_componente"] == pytest.approx(cfg["varianza_compleja"] / 2)
    assert cfg["snr_muestras_db"] == pytest.approx(snr_desde_ebn0(7.0, 4.0))
    _, w = agregar_awgn(x, cfg, np.random.default_rng(5))
    ini, fin = nucleo
    assert np.var(w[ini:fin].real) == pytest.approx(cfg["varianza_por_componente"], rel=0.02)
    assert np.var(w[ini:fin].imag) == pytest.approx(cfg["varianza_por_componente"], rel=0.02)
    v = verificar_ruido(w, cfg)
    assert v["compatible_con_modelo"]
    assert v["ebn0_medido_db"] == pytest.approx(7.0, abs=0.05)


def test_eb_incluye_la_portadora_residual():
    tx = transmitir(np.random.default_rng(6).integers(0, 2, 500, dtype=np.uint8), filtro_bordes())
    cfg = configurar_awgn(tx["iq"], FS_F, RB_F, tx["nucleo"], 10.0)
    assert cfg["potencia_senal"] == pytest.approx(1.0)     # g normaliza portadora + datos
    assert cfg["varianza_compleja"] == pytest.approx(16 / 10.0)


def test_verificar_ruido_detecta_una_potencia_equivocada():
    x = np.ones(20000, complex)
    cfg = configurar_awgn(x, 4.0, 1.0, [0, 20000], 3.0)
    w = 1.2 * np.sqrt(cfg["varianza_por_componente"]) * (np.random.default_rng(7).standard_normal((20000, 2))
                                                        @ [1, 1j])
    v = verificar_ruido(w, cfg)
    assert not v["compatible_con_modelo"] and not v["controles"]["potencia_compleja"]


@pytest.mark.parametrize("nucleo", [[0, 0], [-1, 5], [0, 101], [0.0, 5]])
def test_configurar_awgn_rechaza_nucleos_invalidos(nucleo):
    with pytest.raises(ValueError):
        configurar_awgn(np.ones(100, complex), 4.0, 1.0, nucleo, 3.0)


# ------------------------------------------------------------ fórmulas de desempeño
def test_q_en_valores_conocidos():
    assert q(0) == 0.5
    assert q(1) == pytest.approx(0.15865525393145707, rel=1e-12)
    assert q(3) == pytest.approx(1.3498980316300946e-3, rel=1e-12)
    assert q(-1) == pytest.approx(1 - q(1))


def test_wilson_en_valores_conocidos():
    lo, hi = wilson(10, 100)
    assert (lo, hi) == pytest.approx((0.055229, 0.174366), abs=1e-6)
    lo, hi = wilson(0, 1000)
    assert lo == pytest.approx(0.0, abs=1e-15) and hi == pytest.approx(3.8268e-3, rel=1e-3)   # Wald daría [0, 0]
    assert wilson(50, 50)[1] == 1.0


def test_pb_qpsk_y_variantes_coinciden_donde_deben():
    g6 = 10**0.6
    assert pb_qpsk(g6) == pytest.approx(0.0023882907809328075, rel=1e-12)
    assert pb_qpsk(1.0) == pytest.approx(0.07864960352514255, rel=1e-12)
    assert pb_qpsk_fase(g6, 0.0) == pytest.approx(pb_qpsk(g6))
    assert pb_qpsk_fase(g6, math.radians(15)) == pytest.approx(0.01164068631284406, rel=1e-10)
    assert pb_qpsk_fase(g6, math.pi / 4) == pytest.approx(0.5 * (0.5 + q(2 * math.sqrt(g6))))
    assert pb_antipodal_prior(g6, 0.5) == pytest.approx(pb_qpsk(g6))
    assert pb_antipodal_prior(g6, 0.5, umbral_map=False) == pytest.approx(pb_qpsk(g6))
    for p0 in (0.6, 0.9):
        assert pb_antipodal_prior(1.0, p0) < pb_antipodal_prior(1.0, p0, umbral_map=False)
    assert pb_antipodal_prior(1.0, 0.9) == pytest.approx(0.03899563972715552, rel=1e-10)


def test_pb_manchester_y_penalizacion_de_la_portadora():
    assert pb_teorica(10) == pytest.approx(5.3755588364750423e-05, rel=1e-10)
    assert pb_teorica(6, beta_deg=90) == pytest.approx(pb_qpsk(10**0.6))      # sin portadora = BPSK
    pen = -10 * math.log10(math.sin(math.radians(60))**2)
    assert pen == pytest.approx(1.2494, abs=1e-4)
    assert pb_teorica(8 + pen) == pytest.approx(pb_qpsk(10**0.8))


def test_evm_y_conversiones_de_eb_n0():
    ref = np.array([1, -1, 1j, -1j])
    assert evm(ref, ref) == 0.0
    assert evm(ref * 1.1, ref) == pytest.approx(0.1)
    gb = 10**0.6
    assert ebn0_desde_evm_qpsk(1 / math.sqrt(2 * gb)) == pytest.approx(6.0)
    assert ebn0_desde_snr(snr_desde_ebn0(6.0, 4.0), 4.0) == pytest.approx(6.0)
    assert ebn0_desde_snr(0.0, 4.0) == pytest.approx(10 * math.log10(4))


# ------------------------------------------------------------ BER simulada
def test_ber_qpsk_a_6_db_dentro_del_intervalo_de_wilson():
    rng = np.random.default_rng(8)
    bits = rng.integers(0, 2, 200_000, dtype=np.uint8)
    a, x, g, p, nucleo = qpsk_tx(bits)
    r, _ = agregar_awgn(x, configurar_awgn(x, FS, RB, nucleo, 6.0), rng)
    err = np.count_nonzero(demapear_qpsk(qpsk_rx(r, p, g, a.size)) != bits)
    lo, hi = wilson(err, bits.size)
    assert lo <= pb_qpsk(10**0.6) <= hi


def test_manchester_ida_y_vuelta():
    rng = np.random.default_rng(9)
    bits = rng.integers(0, 2, 3000, dtype=np.uint8)
    tx = transmitir(bits, filtro_bordes())
    rx = ReceptorManchester(tx)
    z0 = rx.observar(tx["iq"])
    np.testing.assert_array_equal(rx.decidir(z0), bits)
    assert rx.evm(z0) < 5e-3
    r, _ = agregar_awgn(tx["iq"], configurar_awgn(tx["iq"], FS_F, RB_F, tx["nucleo"], 16.0), rng)
    np.testing.assert_array_equal(rx.decidir(rx.observar(r)), bits)
    # La portadora da la fase: se rota, se estima y se corrige.
    rr = r * np.exp(1j * 0.4)
    th = estimar_fase(rr, tx["nucleo"])
    assert th == pytest.approx(0.4, abs=0.02)
    np.testing.assert_array_equal(rx.decidir(rx.observar(rr, fase=th)), bits)


# ------------------------------------------------------------ anclas del Lab 3 entregado
SEMILLA_QPSK, SEMILLA_FWD = 20261126, 20261128
GRILLA = [0, 2, 4, 6, 8, 10]


@pytest.fixture(scope="module")
def retorno():
    bits = bits_audio()[:65536]
    a, x, g, p, nucleo = qpsk_tx(bits)
    return dict(bits=bits, a=a, x=x, g=g, p=p, nucleo=nucleo)


@pytest.fixture(scope="module")
def forward():
    bits = bits_texto()
    tx = transmitir(bits, filtro_bordes())
    return dict(bits=bits, tx=tx, rx=ReceptorManchester(tx))


def recibir_qpsk(R, db, bloque, punto=None):
    cfg = configurar_awgn(R["x"], FS, RB, R["nucleo"], db)
    punto = GRILLA.index(db) if punto is None else punto
    return agregar_awgn(R["x"], cfg, np.random.default_rng(np.random.SeedSequence([SEMILLA_QPSK, 36, punto, bloque])))


def recibir_fwd(F, db, punto, bloque):
    cfg = configurar_awgn(F["tx"]["iq"], FS_F, RB_F, F["tx"]["nucleo"], db)
    rng = np.random.default_rng(np.random.SeedSequence([SEMILLA_FWD, 77, punto, bloque]))
    return agregar_awgn(F["tx"]["iq"], cfg, rng)


def test_ancla_entradas_del_lab3(retorno, forward):
    # Bits de entradas/bits_lab2.npy y entradas/forward/bits-entrada.npy.
    assert sha(retorno["bits"]) == "7fa03e8f11256242a863bdaa7de12e5ad4e791a120544673a32ab7f870d688cf"
    assert sha(forward["bits"]) == "a627f59af98d3ff4c597c7e99982cf1b4b7a615b1b3a044042a23a8f7a045891"
    assert retorno["g"] == pytest.approx(2.8284427326621597, rel=1e-12)
    iq = {48: 0.8557476788457488 + 0.8557476788457486j, 1000: 0.6581378410291192 + 0.6911496845568218j,
          131072: 0.8557476788457488 - 0.777941376219947j, 262136: 0.7749462465408393 + 0.8557476788457488j}
    assert retorno["x"].size == 262185
    for i, v in iq.items():
        assert retorno["x"][i] == pytest.approx(v, abs=1e-12)
    iqf = {0: -0.0015910855972625754 - 0.02204672874919882j, 100: 0.5007881921986805 + 0j,
           14400: 0.5007881921986805 + 0.8500365939799653j, 28800: 0.5023792777959432 - 0.9710312265333164j}
    assert forward["tx"]["iq"].size == 28848
    for i, v in iqf.items():
        assert forward["tx"]["iq"][i] == pytest.approx(v, abs=1e-12)


def test_ancla_sin_ruido(retorno, forward):
    R, F = retorno, forward
    z = qpsk_rx(R["x"], R["p"], R["g"], R["a"].size)
    assert evm(z, R["a"]) == pytest.approx(0.0024153327762194256, rel=1e-9)
    z0 = F["rx"].observar(F["tx"]["iq"])
    assert F["rx"].evm(z0) == pytest.approx(0.00161826059568079, rel=1e-9)


def test_ancla_retorno_qpsk(retorno):
    R = retorno
    n = R["a"].size

    def errores(r, delta=0, fase=0.0):
        z = qpsk_rx(r, R["p"], R["g"], n, delta) * np.exp(1j * fase)
        return int(np.count_nonzero(demapear_qpsk(z) != R["bits"]))

    r, w = recibir_qpsk(R, 6, 0)
    v = verificar_ruido(w, configurar_awgn(R["x"], FS, RB, R["nucleo"], 6))
    assert v["ebn0_medido_db"] == pytest.approx(6.000893, abs=1e-5)
    assert errores(r) == 171                                       # bloque de referencia
    seis = [recibir_qpsk(R, 6, b)[0] for b in range(2)]
    assert sum(errores(r) for r in seis) == 334
    assert sum(errores(r, -1) for r in seis) == 804
    assert sum(errores(r, +1) for r in seis) == 863
    assert sum(errores(r, fase=math.radians(15)) for r in seis) == 1482
    for db, esperado in ((0, 5180), (2, 2505), (4, 785)):
        assert errores(recibir_qpsk(R, db, 0)[0]) == esperado


def test_ancla_map_con_priors_desiguales(retorno):
    # P(0) = 0,9 a 0 dB, 8 bloques: 41 034 errores ML y 20 591 MAP.
    R = retorno
    c, et = tabla_qpsk()
    cfg = configurar_awgn(R["x"], FS, RB, R["nucleo"], 0)
    escala = R["g"] * np.vdot(R["p"], R["p"]).real
    sigma2 = cfg["varianza_por_componente"] * np.vdot(R["p"], R["p"]).real / escala**2
    prior = np.array([np.prod([0.9 if b == 0 else 0.1 for b in fila]) for fila in et])
    eml = emap = 0
    for b in range(8):
        rng = np.random.default_rng(np.random.SeedSequence([SEMILLA_QPSK, 37, 2, 0, b]))
        bb = (rng.random(65536) >= 0.9).astype(np.uint8)
        r, _ = agregar_awgn(conformar(mapear_qpsk(bb), R["p"], L) * R["g"], cfg, rng)
        z = qpsk_rx(r, R["p"], R["g"], 32768)
        eml += np.count_nonzero(demapear_bits(detectar_simbolos(z, c)[1], et) != bb)
        imap = detectar_simbolos(z, c, probabilidades=prior, varianza_eje=sigma2)[1]
        emap += np.count_nonzero(demapear_bits(imap, et) != bb)
    assert (eml, emap) == (41034, 20591)


def test_ancla_forward_manchester(forward):
    F = forward
    rx, bits = F["rx"], F["bits"]

    def errores(r, fase=0.0):
        return int(np.count_nonzero(rx.decidir(rx.observar(r, fase=fase)) != bits))

    assert errores(recibir_fwd(F, 6, 97, 0)[0]) == 9
    assert sum(errores(recibir_fwd(F, 0, 0, b)[0]) for b in range(37)) == 7437
    th = math.radians(15)
    sin_corr = corr = 0
    est = []
    for b in range(37):
        rr = recibir_fwd(F, 6, 3, b)[0] * np.exp(1j * th)
        est.append(estimar_fase(rr, F["tx"]["nucleo"]))
        sin_corr += errores(rr)
        corr += errores(rr, est[-1])
    assert (sin_corr, corr) == (601, 462)
    assert math.degrees(np.mean(est)) == pytest.approx(15.069040704912204, abs=1e-9)


def test_ancla_texto_recibido_a_6_db(forward):
    # recuperacion.texto_recibido(6) del Lab 3: default_rng(7) sobre la IQ completa.
    F = forward
    cfg = configurar_awgn(F["tx"]["iq"], FS_F, RB_F, F["tx"]["nucleo"], 6)
    r, _ = agregar_awgn(F["tx"]["iq"], cfg, np.random.default_rng(7))
    assert np.count_nonzero(F["rx"].decidir(F["rx"].observar(r)) != F["bits"]) == 9
