#import "/comun.typ": *

= Sección de ejemplo <sec:ejemplo>

== Teoría antes que implementación

La probabilidad de error de bit de QPSK con Gray en ruido blanco es

$ P_b = Q(sqrt(2 E_b / N_0)) $ <ec:pb>

y a $E_b slash N_0 = "9,6"$ dB vale $10^(-5)$. La @ec:pb se usa en la @sec:ejemplo, la @fig:ejemplo la grafica y la @tab:ejemplo reúne los parámetros.

#fig("ejemplo", [Probabilidad de error de bit de QPSK en ruido blanco], ancho: 80%,
  nota: [Curva teórica; no es una medición.])

#figure(
  tabla((5cm, 1fr), alinear: (left, center), [Parámetro], [Valor],
    [Tasa de símbolos], [1,024 Mbaud],
    [Muestras por símbolo], [8]),
  caption: [Parámetros de ejemplo],
  kind: table,
) <tab:ejemplo>

#decision[*Por qué se eligió así.* Una decisión de diseño se resume en un recuadro: qué se eligió, frente a qué alternativa y con qué cifra se justifica.]
