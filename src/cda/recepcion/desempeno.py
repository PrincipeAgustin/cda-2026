"""Métricas de desempeño: Q, intervalo de Wilson, Pb teóricas, EVM y Eb/N0.

La EVM es el RMS del error relativo a la potencia de la referencia TX y las
conversiones Eb/N0 <-> SNR usan la convención de ``awgn`` (Eb discreta = Ps·Fs/Rb).

``gamma_b`` es Eb/N0 lineal.
"""

from __future__ import annotations

import math

import numpy as np


def q(x):
    """Q(x) = P(N(0,1) > x)."""
    return .5*math.erfc(float(x)/math.sqrt(2))


def wilson(k, n, z=1.959963984540054):
    """Intervalo de Wilson (score) al 95 % para una proporcion k/n.

    Wilson (1927); Brown, Cai y DasGupta (2001) lo recomiendan frente a Wald
    cuando p es chica. Supone errores Bernoulli independientes.
    """
    p = k/n; d = 1+z*z/n
    centro = (p+z*z/(2*n))/d
    medio = z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d
    return (0.0 if k == 0 else max(0.0, centro-medio)), min(1.0, centro+medio)


def pb_qpsk(gamma_b):
    """Pb de QPSK Gray coherente en AWGN: Q(sqrt(2 Eb/N0)) (igual a BPSK)."""
    return q(math.sqrt(2*gamma_b))


def pb_qpsk_fase(gamma_b, theta):
    """Pb de QPSK Gray coherente con error de fase estatico theta (|theta|<45 grados).

    La rotacion mezcla I y Q (Proakis y Salehi, 2008, sec. 5.2): el bit de una rama
    ve la amplitud A(cos(theta) -+ sin(theta)) segun el signo del bit de la otra.
    """
    a = math.sqrt(2*gamma_b)
    return .5*(q(a*(math.cos(theta)-math.sin(theta)))+q(a*(math.cos(theta)+math.sin(theta))))


def pb_antipodal_prior(gamma_b, p0, umbral_map=True):
    """Pb por rama de QPSK Gray con P(bit=0)=p0, bit 0 -> +A.

    Normalizacion Es=1: A=1/sqrt(2), sigma^2 = N0/2 = 1/(4 gamma_b).
    Umbral MAP t = sigma^2/(2A) ln((1-p0)/p0) (Proakis y Salehi, 2008, ec. 4.2-32);
    ML usa t = 0.
    """
    A = 1/math.sqrt(2); s = math.sqrt(1/(4*gamma_b))
    t = s*s/(2*A)*math.log((1-p0)/p0) if umbral_map else 0.0
    return p0*q((A-t)/s)+(1-p0)*q((A+t)/s)


def evm(z, ref):
    """EVM RMS (fracción): sqrt(sum|z - ref|^2 / sum|ref|^2), referencia = símbolos TX."""
    z, ref = np.asarray(z), np.asarray(ref)
    return float(np.sqrt(np.sum(np.abs(z-ref)**2)/np.sum(np.abs(ref)**2)))


def ebn0_desde_snr(snr_db, muestras_por_bit):
    """Eb/N0 [dB] desde la SNR por muestra (Ps/sigma_w^2) [dB]: SNR + 10 log10(Fs/Rb)."""
    return float(snr_db + 10*math.log10(muestras_por_bit))


def snr_desde_ebn0(ebn0_db, muestras_por_bit):
    """SNR por muestra [dB] que corresponde a un Eb/N0 [dB] (inversa de ebn0_desde_snr)."""
    return float(ebn0_db - 10*math.log10(muestras_por_bit))


def ebn0_desde_evm_qpsk(evm_rms):
    """Eb/N0 [dB] estimado desde la EVM de QPSK con Es = 1: 10 log10(1/(2 EVM^2))."""
    return float(10*math.log10(1/(2*evm_rms**2)))
