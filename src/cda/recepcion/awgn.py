"""Canal AWGN complejo: convención de energía total por bit de información.

La potencia de la señal se mide en el núcleo de la IQ transmitida (sin los transitorios del filtro), incluida la
portadora residual si existe: Eb es la energía total gastada por bit, no solo la de los datos.

    Eb (discreta) = Ps * Fs/Rb,   N0 = Eb/(Eb/N0),   w ~ CN(0, N0)
"""

from __future__ import annotations

import numpy as np


def configurar_awgn(iq_tx, fs_hz, rb_bit_s, nucleo_indices, ebn0_db):
    """Varianza del ruido para un Eb/N0 dado, midiendo Ps en ``iq_tx[ini:fin]``."""
    x = np.asarray(iq_tx)
    if x.ndim != 1 or len(x) == 0 or not np.isfinite(x).all():
        raise ValueError("La IQ debe ser un vector finito no vacio.")
    if not (np.isfinite(fs_hz) and np.isfinite(rb_bit_s) and fs_hz > 0 and rb_bit_s > 0):
        raise ValueError("Fs y Rb deben ser positivas y finitas.")
    if not np.isfinite(ebn0_db):
        raise ValueError("Eb/N0 debe ser finito.")
    ini, fin = nucleo_indices
    if not (isinstance(ini, (int, np.integer)) and isinstance(fin, (int, np.integer))
            and 0 <= ini < fin <= len(x)):
        raise ValueError("Nucleo fuera de rango o vacio.")
    ps = float(np.mean(np.abs(x[ini:fin])**2))
    if ps <= 0:
        raise ValueError("La potencia de referencia debe ser positiva.")
    gamma_b = float(10.0**(ebn0_db/10.0))
    if not np.isfinite(gamma_b) or gamma_b <= 0:
        raise ValueError("Eb/N0 fuera del rango numerico soportado.")
    muestras_por_bit = float(fs_hz/rb_bit_s)
    # Energia discreta por bit = energia temporal por bit * Fs.
    eb_discreto = ps*muestras_por_bit
    var_compleja = eb_discreto/gamma_b
    return dict(ebn0_db=float(ebn0_db), potencia_senal=ps,
                muestras_por_bit=muestras_por_bit, eb_discreto=eb_discreto,
                varianza_compleja=var_compleja,
                varianza_por_componente=var_compleja/2,
                snr_muestras_db=float(10*np.log10(ps/var_compleja)),
                nucleo_indices=[int(ini), int(fin)])


def agregar_awgn(iq_tx, configuracion, rng):
    """r=s+w, w=sqrt(v/2)*(zI+j*zQ); zI,zQ normales independientes. Devuelve (r, w)."""
    x = np.asarray(iq_tx)
    escala = np.sqrt(configuracion['varianza_por_componente'])
    w = escala*(rng.standard_normal(len(x)) + 1j*rng.standard_normal(len(x)))
    return x+w, w


def verificar_ruido(w, configuracion):
    """Diagnosticos de consistencia estadistica; no prueban gaussianidad/independencia.

    Se usan margenes diagnosticos de cinco errores estandar aproximados.
    No se rechazan ni regeneran realizaciones para forzar el cumplimiento.
    """
    ini, fin = configuracion['nucleo_indices']
    z = np.asarray(w)[ini:fin]/np.sqrt(configuracion['varianza_por_componente'])
    n = len(z)
    if n < 100:
        raise ValueError('Se requieren al menos 100 muestras para estos diagnosticos.')
    componentes = [z.real, z.imag]
    resultados = {}
    controles = {}
    for nombre, c in zip(['I', 'Q'], componentes):
        centrada = c-c.mean()
        var = np.mean(centrada**2)
        skew = float(np.mean(centrada**3)/var**1.5)
        kurt = float(np.mean(centrada**4)/var**2-3)
        resultados[nombre] = dict(media_estandarizada=float(c.mean()),
            varianza_estandarizada=float(var), asimetria=skew, exceso_curtosis=kurt)
        controles[nombre+'_media'] = bool(abs(c.mean()) < 5/np.sqrt(n))
        controles[nombre+'_varianza'] = bool(abs(var-1) < 5*np.sqrt(2/n))
        controles[nombre+'_asimetria'] = bool(abs(skew) < 5*np.sqrt(6/n))
        controles[nombre+'_curtosis'] = bool(abs(kurt) < 5*np.sqrt(24/n))
    correlacion_iq = float(np.corrcoef(*componentes)[0,1])
    controles['correlacion_IQ'] = bool(abs(correlacion_iq) < 5/np.sqrt(n))
    lags = {}
    for nombre, c in zip(['I', 'Q'], componentes):
        c = c-c.mean()
        for lag in [1, 2, 8, 16]:
            rho = float(np.dot(c[:-lag], c[lag:])/np.dot(c,c))
            lags[f'{nombre}_{lag}'] = rho
            controles[f'correlacion_{nombre}_{lag}'] = bool(abs(rho) < 5/np.sqrt(n))
    pn = float(np.mean(np.abs(np.asarray(w)[ini:fin])**2))
    controles['potencia_compleja'] = bool(abs(pn/configuracion['varianza_compleja']-1) < 5/np.sqrt(n))
    snr = float(10*np.log10(configuracion['potencia_senal']/pn))
    gamma_estimada = snr+10*np.log10(configuracion['muestras_por_bit'])
    return dict(n_muestras_nucleo=n, componentes=resultados,
        correlacion_IQ=correlacion_iq, autocorrelaciones=lags,
        potencia_ruido_medida=pn, snr_muestras_medido_db=snr,
        ebn0_medido_db=float(gamma_estimada), controles=controles,
        compatible_con_modelo=all(controles.values()))
