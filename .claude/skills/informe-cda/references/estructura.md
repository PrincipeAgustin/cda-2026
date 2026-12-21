# Estructura de los informes

## Informe de un laboratorio

| Sección | Contenido |
|---|---|
| Resumen y alcance | qué se hizo, el resultado principal con cifras y qué queda fuera |
| 1 Objetivos | lista numerada y verificable («demostrar que…», «medir…») |
| 2 Marco teórico | lo necesario para el lab, con ecuaciones numeradas |
| 3 Método | parámetros (tabla), herramientas y cómo se midió |
| 4… Desarrollo | una sección por bloque de la cadena: teoría, implementación y medición |
| N Resultados | curvas contra la teoría y tablas, con intervalos |
| N+1 Conclusiones | qué se cumplió, con cifras, y qué se mejoraría |
| Referencias | APA 7 |

## Informe integral del SDR (referencia de lo ya escrito)

| Sección | Contenido | Figuras clave |
|---|---|---|
| Resumen y alcance | enlace sobre un Pluto+, resultados de punta a punta | |
| 1 Objetivos | | |
| 2 Marco teórico | cadena de los labs, SDR y envolvente compleja, modelo del canal (CFO, SRO, fase, retardo), Schmidl y Cox, temporización por LTF, CFO fino en cascada, Costas, portadora residual, paquetización (ASM, CRC, blanqueo, entrega sin canal de vuelta), presupuesto de enlace con piso de EVM | plataforma, corrimientos frente a ppm, lazo de Costas |
| 3 Problema, plataforma y método | parámetros de los dos enlaces, Pluto+, emulador y niveles de validación | cadena completa, arquitectura del software |
| 4 Paquetización: la capa de enlace | por qué hacen falta paquetes, formato, CRC-16, blanqueo, entrega por lotes sobre el _buffer_ cíclico | encapsulado, formato del paquete a escala, efecto del blanqueo, _buffer_ cíclico |
| 5 Entramado físico del retorno | partes de la trama (STF, LTF, payload, GAP), diseño de cada una con su rango y su costo, eficiencia | trama a escala de tiempo, forma de onda, reparto del tiempo y tasa útil |
| 6 Receptor del retorno | detección, CFO, temporización, fase y Costas, EVM | receptor por bloques con dos ramas, métrica, umbral, CFO, temporización, constelaciones |
| 7 Enlace de ida | trama Proximity-1, sobremuestreo L = 40, frecuencia intermedia, portadora como referencia, sincronismo | trama de ida, receptor de ida, plan de frecuencias, espectro, portadora |
| 8 Presupuesto y ganancias | modelo, tabla de presupuesto, elección de ganancias, predicción frente a medición | presupuesto frente a ganancia |
| 9 Resultados | BER en el emulador, Eb/N0 en el banco, límite, robustez, punta a punta | BER con intervalos |
| 10 Particularidades del equipo | lo que el hardware obligó a cambiar | |
| 11 Compromisos, mejoras y conclusiones | | |
| Referencias | | |

## Énfasis en la implementación sobre el SDR

Cuando el pedido pone el foco en «lo necesario para implementar sobre el SDR», la
paquetización y el entramado son el núcleo del informe y cada uno lleva:

1. **El problema que resuelve.** El receptor recibe _buffers_ sueltos de un transmisor
   cíclico, sin canal de vuelta; cada trama tiene que ser autosuficiente.
2. **Un diagrama de encapsulado** desde la fuente hasta las muestras: segmentación, encabezado,
   CRC, blanqueo, símbolos y trama.
3. **El formato a escala**, en bits y en tiempo, con cada campo dimensionado: «16 bits de
   secuencia alcanzan para 65 535 paquetes; el audio usa 40 014».
4. **El diseño de cada parte del preámbulo**, con el rango que fija («el período del STF fija
   ±256 kHz de CFO grueso») y lo que cuesta en tiempo.
5. **La eficiencia** (útil / total) y la tasa útil máxima frente a la medida, con la causa de
   la diferencia.
6. **Recuadros de decisión** para cada elección que se aparta de la norma de referencia.
