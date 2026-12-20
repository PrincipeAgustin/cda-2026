# Laboratorio 2: modulación y pulso formador

Notebook: [`notebooks/02_modulacion.ipynb`](../notebooks/02_modulacion.ipynb) · Biblioteca: [`src/cda/modulacion`](../src/cda/modulacion) · Pruebas: [`tests/test_modulacion.py`](../tests/test_modulacion.py)

## Problema

El Lab 1 dejó dos secuencias de bits: el audio del rover (256 kbit/s, ya aleatorizado) y el parche de texto del
orbitador (1800 bits). El enlace de retorno lleva el audio a 2048 kbit/s, la tasa documentada para ese modo. El Lab 2 las convierte en señales IQ en banda base, aptas para un SDR, y estudia
cómo las modifica un canal selectivo conocido. No hay ruido, receptor ni decisión: las métricas son de forma de
pulso, banda y potencia.

Para no inventar tasas ni modos se toma el presupuesto TGO–M20 del *Mars Relay Network Handbook* (tablas 3-18 y 3-20):

| Enlace | Documentado | Adoptado |
|---|---|---|
| Retorno (audio) | BPSK, portadora suprimida, 2048 kbit/s | BPSK en el Lab 2; QPSK Gray desde el Lab 3 |
| Forward (texto) | Bi-Phase-L, portadora residual (1,047 rad), 32 kbit/s | Manchester, β = 60°, 32 kbit/s |

El pulso y el canal no figuran en esas tablas: son elecciones académicas.

## Decisiones

**Pulso: RRC, α = 0,35, span 6, L = 8.** El transmisor usa la raíz de coseno alzado y el receptor su filtro
acoplado; la cascada es un coseno alzado, que cumple Nyquist salvo por el truncamiento del FIR. En un barrido de
nueve candidatos (α ∈ {0,20; 0,35; 0,50}, span ∈ {4, 6, 10}), α = 0,35 con span 6 deja 0,10 % de ISI con
49 coeficientes. α = 0,20 ahorraría un 11 % de banda pero necesita span 10 (81 coeficientes, 65 % más) para llegar
a 0,40 %. La ISI no baja monótonamente con el span porque los errores de truncamiento se cancelan o suman según dónde
cae el corte. L = 8 da Fs/B ≈ 5,9, deja el eco en un número entero de muestras y subir L no mejora la ISI.

**Audio: BPSK en el Lab 2, QPSK después.** Con el mismo pulso y los mismos 65 536 bits, BPSK ocupa
B99 = 2,388 MHz a 16,384 MS/s y QPSK 1,192 MHz a 8,192 MS/s. Ambas tienen PAPR de 3,74 dB (envolvente pico
≈ 1,54 con potencia media 1). El informe del Lab 2 eligió BPSK por fidelidad al modo documentado, porque la banda no
es el recurso escaso, y dejó QPSK como alternativa cuantificada. El Lab 3 adoptó QPSK Gray: tiene la misma BER por
energía de bit, ocupa la mitad de banda y de Fs, y el eco la afecta menos de la mitad. El resto del repositorio usa
QPSK. Convención: el segundo bit del par decide el signo de I y el primero el de Q (0 → +).

**Texto: Manchester con portadora residual (β = 60°).** Manchester garantiza una transición por bit (en el parche,
NRZ llega a una racha de 12 bits sin transiciones) y anula el espectro en f = 0, donde va la portadora. Costos:

- Banda: B99 de datos de 77 kHz contra 53,5 kHz de NRZ con el mismo RRC, ≈ 44 % más (el informe da 43 %, con
  53,75 kHz). A 32 kbit/s son unos 23 kHz; a 2048 kbit/s serían megahertz, por eso el retorno usa NRZ.
- Potencia: la portadora se lleva cos²60° = 25 %, 1,25 dB menos para los datos. A cambio, el receptor tiene una
  referencia de fase que sigue un PLL común. Es el índice de la capa física Proximity-1 y el forward tiene 20,5 dB
  de margen.

Las dos decisiones están acopladas: con NRZ los datos tendrían su máximo justo donde está la línea de portadora.

**Conformación Manchester por impulsos.** El primer ensayo retuvo cada mitad durante L muestras antes del RRC.
Eso agrega un rectángulo de Tb/2 al pulso, que deja de ser raíz de Nyquist: 15,9 % de ISI en los instantes de bit,
invisible si solo se verifica el FIR. Con un impulso por mitad, el pulso de bit es p[n] − p[n − L] y la ISI baja a
0,07 %. La señal se arma de forma lineal, s = g (cos β · w + j sin β · x), con la portadora w como rama separada.

## Canal selectivo

h[n] = δ[n] + 0,2 δ[n − n₁], con τ = Tb/2 del audio (244 ns): |H| entre 0,8 y 1,2 con período 4,096 MHz. Se aplica
sin compensar y con la misma τ física para las dos fuentes.

| | BPSK | QPSK | Texto |
|---|---|---|---|
| τ en muestras | 4 | 2 | 0,125 (retardo fraccionario) |
| Variación de \|H\| en la banda | 2,39 dB | 0,67 dB | 0,003 dB |
| ISI tras el canal, referencia RRC | 11,1 % | 4,8 % | — |
| ISI con referencia RRC * h | 7,1 % | 1,9 % | — |
| Potencia de salida | +1,10 dB | +1,45 dB | +1,58 dB (ganancia ≈ 1,2) |

El mismo eco deforma el audio y es casi una ganancia para el texto, cuya banda es unas 50 veces menor que el
período de |H|. Incluir h en la referencia acoplada no anula los vecinos: el filtro acoplado maximiza la energía,
no fuerza ceros.

## Qué queda para el Lab 3

- **Filtro acoplado**: RRC del transmisor o RRC * h, con la ISI residual del eco.
- **Sincronismo de símbolo**: retardo del FIR (24 muestras) más el del canal.
- **Referencia de fase**: ambigüedad de 90° en QPSK; en el texto, la portadora residual.
- **Ruido**: AWGN referido a la potencia unitaria del núcleo; BER con y sin canal.
- **Escalado para el SDR**: pico de envolvente ≈ 1,54 con potencia media 1.

## Referencias

- Chamberlain, N. F. (Ed.). (2026). *Mars Relay Network Handbook* (Release 4, JPL D-71874). Tablas 3-18 y 3-20.
- CCSDS. (2013). *Proximity-1 Space Link Protocol — Physical Layer* (CCSDS 211.1-B-4). §3.3.5.
- CCSDS. (2020). *Proximity-1 Space Link Protocol — Data Link Layer* (CCSDS 211.0-B-6). Anexo G.
- NASA/JPL y ESA. (2025). *TSP for the Mars Relay Network Participation Guide*, v1.0. §2.5 y §4.3.4.
- Martin, W. L., Yan, T.-Y. y Lam, L. V. (1997). *Efficient modulation methods study at NASA/JPL, Phase 3*. SFCG.
- Simon, M. K. y Hamkins, J. (2006). Carrier synchronization. En *Autonomous Software-Defined Radio Receivers for
  Deep Space Applications*, DESCANSO vol. 9.
- MathWorks. *Raised cosine filtering*. Documentación de Communications Toolbox.
