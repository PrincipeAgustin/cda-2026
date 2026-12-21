# Redacción

## Tono y lengua

- Español neutro y técnico, en impersonal o en primera del plural («se estima», «elegimos»),
  sin cambiar de una forma a la otra dentro de una sección.
- Oraciones cortas, una idea por oración. Cada párrafo empieza por su conclusión y después la
  justifica.
- **Sin rayas (—).** Los incisos van entre comas o paréntesis; las enumeraciones y
  explicaciones, después de dos puntos.
  - Mal: «El resto —QPSK, RRC, Manchester— se usó tal cual».
  - Bien: «El resto se usó tal cual: QPSK, RRC y Manchester».
- Nada de relleno ni de adjetivos de venta («robusto», «potente», «eficiente») sin una cifra
  que los respalde. «Funciona» se dice con una medición.
- Los términos en inglés van en itálica la primera vez que aparecen y se explican (_buffer_,
  _roll-off_). Las siglas se definen en su primer uso: «corrimiento de frecuencia de portadora
  (CFO)».
- Código e identificadores van en monoespaciado: `elegir_ganancias`, `adi.Pluto`.

## Números y unidades

- Decimal con coma: `2,048 Mbit/s`. Los miles se separan con espacio en el texto
  (`38 412 784`); los números de norma conservan su punto (`CCSDS 211.2-B-3`).
- Entre el número y la unidad va un espacio (`15 cm`, `−20 dB`, `8,192 MSps`).
- Las cifras redondeadas dicen hasta dónde valen. Una diferencia se da con su signo y su
  referencia: «0,2 dB peor que la teoría», no «muy cerca».
- **Cada cifra dice de dónde sale:**
  - **teoría**: ecuación citada;
  - **diseño**: parámetro del código;
  - **emulador**: medición con `plutoemu`, con condiciones y cantidad de bits o tramas;
  - **banco**: medición con el Pluto+, con ganancias, frecuencia y distancia.

  Nunca se presenta una cifra del emulador como si fuera del banco.
- Una BER medida va con su conteo de bits («6,4·10⁻⁵ sobre 2,3 Mbit»). Con 0 errores se da
  la cota: «menor que 3/N».
- Las cifras salen del repo: del código, de `docs/` o de `presentacion/registros/`. Si hubo
  que calcularlas, el texto dice cómo.

## Estructura de cada sección

1. **Qué problema resuelve**, en un párrafo y sin teoría todavía.
2. **Teoría**, con ecuaciones numeradas y con el porqué de cada término. Se presenta lo
   necesario para entender la implementación, no un tratado.
3. **Implementación**: qué hace el código, con qué parámetros y por qué esos valores.
   - Cada decisión que no es obvia va en un `#decision[…]`, con la alternativa descartada y
     la cifra que decide.
   - Ejemplo: «CRC-16 en lugar del CRC-32 de Proximity-1: con 1024 bits por paquete y un
     millón de paquetes, la probabilidad de aceptar uno corrupto es…».
4. **Qué se midió** y cómo se compara con la teoría, con su figura.

Cada tema se explica **una sola vez** en el informe. Si otra sección lo necesita, lo cita
(«la trama de la @sec:trama»); no lo repite.

## Figuras en el texto

- Antes de la figura, el texto la cita y dice qué mirar en ella: «La @fig:g02_metrica_sc
  muestra la métrica con y sin filtro; a 10 dB la meseta baja de 0,9 a 0,5 sin él».
- Una figura que el texto no explica sobra. Un concepto clave sin figura falta: paquete,
  trama, _buffer_, receptor y plan de frecuencias van siempre dibujados.
- El título de la figura describe el contenido y no la conclusión: «Métrica de Schmidl y Cox
  sobre un _buffer_ del emulador», no «El filtro mejora la detección».

## Referencias (APA 7)

- Se cita autor y año en el texto: (Schmidl y Cox, 1997), o Rice (2009, apéndice C) cuando
  el autor es parte de la oración.
- Las normas llevan su número: (CCSDS, 2019, §3.4.5).
- Lista final ordenada alfabéticamente, con sangría francesa. Los títulos de libros y normas
  van en itálica, y los subtítulos se separan con dos puntos, no con raya.
- Sin fecha conocida, se usa «(s. f.)». No se inventan datos bibliográficos; los que no pudiste
  verificar se señalan al usuario al cerrar.
- No se afirma conformidad con Proximity-1 ni que la NASA haya transmitido estos datos: el
  trabajo es un modelo académico con referencias.

## Datos personales

- Los DNI van solo en la portada y solo en la copia privada.
- Ningún informe con DNI se sube a este repositorio público. Tampoco van emails ni nombres de
  terceros.
