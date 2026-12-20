# Guion SDR paso a paso

## De la simulación al SDR

> Hasta acá vimos que, en simulación, podíamos tomar el audio y el texto, transmitirlos y recuperar la información. Cuando llevamos esa cadena a un **SDR (Software-Defined Radio, radio definida por software)**, aparecieron varios problemas que teníamos que resolver para que funcionara en un equipo real.
>
> El primero tiene que ver con **cuánta información podemos manejar de una vez**. En la simulación podíamos trabajar con arreglos de muestras en la computadora. En el SDR, las muestras se entregan al transmisor y se leen del receptor mediante búferes de capacidad finita. Y el audio, una vez convertido a bits y modulado, se transforma en una señal con muchas muestras. Entonces tenemos que decidir cómo manejar todo ese volumen y qué pasa si durante la transmisión se pierde una parte.
>
> El segundo problema es **cómo sabe el receptor cuándo llegó algo**. En la simulación nosotros generábamos la señal y teníamos control sobre dónde empezaba. En el banco, el receptor puede empezar a capturar antes que el transmisor. En una misma lectura puede haber ruido, el comienzo de una transmisión o una señal que ya venía llegando. Tenemos que encontrar en qué lugar de esas muestras empieza lo que queremos decodificar.
>
> También tenemos que ver **en qué condiciones llega esa señal**. Los osciladores del transmisor y del receptor pueden tener pequeñas diferencias de frecuencia y fase. Eso cambia cómo vemos los puntos de la constelación. Y en el transmisor tenemos que elegir el nivel de las muestras y la ganancia. Con un nivel demasiado bajo, al receptor le cuesta distinguir la señal del ruido. Con un nivel demasiado alto en una etapa del equipo, podemos saturarla y deformar la señal.
>
> Con esos problemas sobre la mesa, armamos un emulador para poder probar cada efecto por separado, repetir las pruebas y ver qué configuraciones tenía sentido verificar después en el banco físico.

## Para qué usamos el emulador

> Queríamos poder variar una condición por vez y repetir la prueba. Para eso usamos **SimPluto**. En el equipo físico usamos `pyadi-iio`, la biblioteca de Python con la que enviamos y capturamos muestras. SimPluto reproduce esas operaciones de transmisión y recepción en software. Eso nos permitió trabajar con la misma lógica de armado y recepción de tramas en los dos entornos.

## Del mensaje a la trama

> Volvamos al audio. Si lo tratamos como una sola unidad, una pérdida en el medio nos deja un archivo incompleto y una recuperación por partes es difícil de organizar. Lo que hicimos fue dividir el mensaje en porciones numeradas. Así podemos identificar cuál llegó, cuál falta y cuáles ya podemos guardar. Cada porción pasa a ser la carga útil de una trama. Y ahí aparece la siguiente pregunta: **una vez que el transmisor armó esas tramas, ¿cómo encuentra el receptor el comienzo de cada una?**

## Preámbulo — Cómo reconoce el receptor que empieza una trama

> Desde el transmisor sabemos dónde empieza cada trama porque la acabamos de armar. El receptor está en otra situación: toma muestras continuamente y tiene que encontrar en qué parte de la captura empieza lo que queremos decodificar.
>
> Para darle esa referencia, ponemos al principio de cada trama un **preámbulo** que conocen el transmisor y el receptor. Lo armamos en dos partes. La primera aprovecha un patrón repetido para detectar la zona de la trama y estimar el corrimiento de frecuencia. La segunda usa una secuencia conocida para ubicar la trama con más precisión y corregir el desfase que quedó.

## STF — Detección y corrección de frecuencia

> La primera parte es el **STF (Short Training Field, campo de entrenamiento corto)**. Su característica es que repite varias veces un patrón corto. El receptor calcula una **autocorrelación con una ventana deslizante**. Va comparando un tramo de las muestras recibidas con otro tramo de esa misma señal, separado por el período del patrón. A esa separación la llamamos **retardo**. Cuando la ventana entra en el STF, los tramos se parecen y la magnitud de la autocorrelación se mantiene alta durante varias posiciones. Ahí tenemos una primera indicación de dónde está la trama.
>
> La misma comparación nos sirve para medir otro efecto. En el banco configuramos los equipos a 915 MHz, pero sus osciladores pueden tener frecuencias reales ligeramente distintas. Si uno va un poco más rápido que el otro, la constelación va girando a medida que recibimos muestras. Ese desajuste es el **CFO (Carrier Frequency Offset, corrimiento de la frecuencia de portadora)**.
>
> Para ver cómo lo medimos, imaginemos que el patrón se repite cada cuatro muestras. El receptor compara la muestra 0 con la 4, la 1 con la 5, la 2 con la 6 y la 3 con la 7. Cada par ocupa el mismo lugar en dos copias sucesivas del patrón. Si el ángulo de la autocorrelación nos da un giro de 8 grados entre las copias, sabemos que esos 8 grados se acumularon en cuatro intervalos. Eso equivale a 2 grados por muestra.
>
> Con ese dato aplicamos una rotación que va cambiando a medida que avanza la señal. Si tomamos la muestra 0 como referencia, corregimos 0 grados en la primera, −2 en la siguiente, −4 en la otra y así seguimos. **La corrección no vuelve a cero al empezar cada copia**. Sigue avanzando durante el resto de la trama, porque el giro que estamos compensando también se va acumulando.

### Qué compara el STF en el receptor

> En la vista «Ventanas de autocorrelación», mostramos las muestras de banda base $r[n]=I[n]+jQ[n]$ de una captura sintética. El receptor todavía no decidió bits. En la implementación del retorno calcula la métrica sobre la señal filtrada. En cada posición compara $r[d+m]$ con $r[d+m+16]$ para $m=0,\ldots,127$. Son dos ventanas de 128 muestras dentro de una **misma captura**. Las ventanas se desplazan muestra a muestra. Buscamos una región de al menos 48 posiciones consecutivas por encima del umbral 0,5; aparte, el receptor verifica que en la captura haya margen para demodular la trama completa.
>
> La métrica normalizada usa la magnitud del producto acumulado para detectar la repetición. En cambio, para estimar frecuencia usamos su fase. Multiplicamos la muestra posterior por el conjugado de la anterior. Por ejemplo, si las dos copias apuntan a 30° y 50°, al conjugar la primera queda −30° y el producto apunta a 20°. El receptor suma los productos de la ventana y luego los valores de todo el tramo detectado. Divide el ángulo obtenido, en radianes, por $2\pi D/f_s$. Con $D=16$ y $f_s=8{,}192$ MS/s, un corrimiento positivo de 40 kHz gira 28,125° entre las copias.
>
> En el plano con I a la derecha y Q hacia arriba, la convención del código es $f_{\mathrm{TX}}-f_{\mathrm{RX}}$. Si el oscilador de transmisión tiene mayor frecuencia, la constelación gira en sentido antihorario. Si tiene menor frecuencia, gira en sentido horario. Para corregir, el receptor gira cada muestra en sentido contrario al estimado. La fase inicial queda para el refinamiento con el LTF.

[Código de la métrica y del estimador](../../src/cda/sdr/deteccion.py) · [Cómo usa el tramo detectado el receptor](../../src/cda/sdr/receptor.py)

## LTF — Sincronización fina y corrección de fase

> Con el STF ya encontramos la zona del preámbulo. Para ubicarla con más precisión usamos el **LTF (Long Training Field, campo de entrenamiento largo)**. El receptor guarda una copia de esa secuencia y calcula una **correlación cruzada** con las muestras recibidas. Va probando distintas posiciones y, cuando la copia y la señal quedan alineadas, aparece un pico. La posición de ese pico nos da una referencia temporal para ubicar los campos que siguen.
>
> Una vez alineado el LTF, también podemos ver cuánto desfase quedó. Pensemos en dos agujas de reloj. Si una gira más rápido, el ángulo entre las dos cambia continuamente. Eso es lo que corregimos con el STF. Después de igualar las velocidades, las agujas todavía pueden quedar separadas por un ángulo fijo. Ese ángulo es lo que estimamos con el LTF.
>
> Por ejemplo, si sabemos que dos símbolos del LTF salieron a 45 y 135 grados y, después de corregir la frecuencia, los vemos a 65 y 155 grados, los dos quedaron desplazados 20 grados. Usamos varios símbolos conocidos para estimar ese ángulo común y reducir el efecto del ruido. Luego aplicamos una rotación fija de −20 grados antes de decidir los símbolos de datos.

## Carga útil de prueba — Detección y errores de bit

> Una vez que el receptor encuentra la trama y corrige la frecuencia y la fase, puede empezar a decidir qué bits llegaron. Para probar si esas decisiones eran correctas, armamos una trama con una secuencia de bits conocida como carga útil. La generamos con una semilla fija, un número que inicializa el generador y nos permite obtener la misma secuencia cada vez que repetimos el ensayo. El receptor detecta y demodula la trama, y recién después el programa compara los bits recuperados con la secuencia que transmitimos.
>
> Eso nos permite responder dos preguntas. Primero, ¿en cuántos intentos encontramos la trama? Segundo, entre las tramas encontradas, ¿cuántos bits decidimos mal? A la proporción de bits erróneos sobre los bits comparados la llamamos **BER (Bit Error Rate, tasa de error de bits)**.
>
> Por ejemplo, si hacemos 40 lecturas, encontramos la trama en 8 y todos los bits de esas 8 coinciden con la referencia, tenemos **20 % de detección y una BER observada de cero**. Las dos cifras juntas nos dicen que, cuando encontramos la trama, pudimos leerla bien, pero nos costó encontrarla.

## Guarda entre tramas

> Los símbolos se transmiten como pulsos que duran varias muestras y se extienden a ambos lados de su instante central. Entonces, aunque ya hayamos enviado el último símbolo de datos, su pulso todavía puede tener una cola. Si ponemos el preámbulo de la siguiente trama inmediatamente después, en esa zona pueden superponerse la cola de los datos anteriores y el comienzo del preámbulo que el receptor está buscando.
>
> Para darle margen a ese comienzo, dejamos una **guarda** al final de cada trama. En nuestra implementación agregamos un tramo de símbolos de valor cero antes de generar la forma de onda. Durante ese tramo dejamos de agregar pulsos nuevos y damos tiempo a que se atenúen las colas de los últimos símbolos. Así, el preámbulo siguiente llega con menos influencia de la trama anterior.
>
> Por ejemplo, si transmitimos dos tramas pegadas, el primer patrón que el receptor intenta reconocer en la segunda puede venir mezclado con las últimas contribuciones de la primera. Con la guarda, dejamos pasar esas contribuciones antes de empezar el siguiente preámbulo. Ese margen tiene un costo: ocupa tiempo de transmisión que no lleva datos útiles.

## Tamaño de la trama de retorno

> En el retorno usamos **QPSK (Quadrature Phase Shift Keying, modulación por desplazamiento de fase en cuadratura)**. Cada símbolo de datos representa dos bits, así que el bloque de 1024 bits se convierte en 512 símbolos. El STF y el LTF también se construyen con puntos de la constelación QPSK, siguiendo secuencias conocidas por el receptor. La guarda usa valores cero. Si sumamos los 32 símbolos del STF, los 64 del LTF, los 512 del bloque y los 64 períodos de la guarda, la trama ocupa 672 períodos de símbolo antes del conformado de pulso.
>
> Para enviar el archivo reservamos 64 de los 1024 bits del bloque para cuatro campos de 16 bits. Tres indican el número de paquete, la cantidad total de paquetes y cuántos bits útiles lleva el paquete. El cuarto es el **CRC (Cyclic Redundancy Check, verificación por redundancia cíclica)**. Quedan hasta 960 bits útiles por paquete. El campo de longitud permite indicar cuánto del último paquete corresponde al mensaje cuando este termina antes de llenar esos 960 bits.
>
> Con bloques más chicos, repetimos más veces el preámbulo, la guarda y los campos de control para mandar el mismo archivo. Con bloques más grandes, esa sobrecarga se reparte entre más datos, pero si falla un paquete hay más datos de ese envío que todavía tenemos que recuperar. Y cuanto más larga es la trama, más muestras ocupa dentro de cada captura del receptor.

## Barrido en el emulador — Bloque, búfer y ganancia

> Una vez definida la estructura de la trama, usamos SimPluto, calibrado con capturas del banco, para explorar varios tamaños de bloque y de búfer. Probamos seis tamaños de bloque, de 512 a 2048 bits, y tres tamaños de búfer, de 16 384 a 65 536 muestras. Queríamos ver cuántas lecturas necesitaba el receptor para recuperar el mismo mensaje. Con un búfer de 32 768 muestras, los bloques de 1024 y 1280 bits fueron dos candidatos interesantes. Con 1280 tuvimos una mediana de lecturas menor, mientras que con 1024 las tres corridas dieron el mismo resultado.
>
> Después nos preguntamos si hacía falta transmitir al nivel que estábamos usando. Mantuvimos fija la ganancia de recepción y fuimos bajando la de transmisión. Para 1024 y 1280 bits, −38 dB fue el ajuste más bajo ensayado en el que recuperamos los tres mensajes completos y no observamos errores en las tramas de prueba. A −39 dB apareció el primer error observado para 1024 bits, aunque todavía encontramos todas las tramas y recuperamos los tres mensajes. A −45 dB el receptor seguía encontrando todas las tramas de prueba, pero ya no lograba recuperar un mensaje completo. Ahí se ve por qué medimos las tres cosas. Encontrar una trama, leer bien sus bits y recuperar el mensaje son resultados distintos.
>
> Con esa comparación sobre la mesa, mostramos las corridas físicas que tenemos para contrastarla. En el banco probamos 768, 1024 y 2048 bits. Para esas capturas también tenemos el tiempo de cada corrida y podemos comparar la tasa útil de punta a punta.

### Resultados del emulador a −10 dB

Con un búfer de 32 768 muestras, los dos candidatos completaron las tres corridas.

| Bloque | Lecturas en las tres corridas | Mediana de lecturas |
|---|---|---:|
| 1024 bits | 16, 16, 16 | 16 |
| 1280 bits | 24, 12, 13 | 13 |

### Barrido de ganancia con 1024 bits y 32 768 muestras

| Ganancia de transmisión | Detecciones | Errores observados | Mensajes recuperados exactos |
|---|---:|---:|---:|
| −38 dB | 150/150 | 0/153 600 | 3/3 |
| −39 dB | 150/150 | 1/153 600 | 3/3 |
| −40 dB | 150/150 | 17/153 600 | 3/3 |
| −45 dB | 150/150 | 2550/153 600 | 0/3 |

[Resultados completos del emulador](../registros/s2_emulador.json)

## Barrido S2 en el banco físico — Detección, BER y tasa útil

> Para evaluar eso, en el banco físico transmitimos por aire con bloques de **768, 1024 y 2048 bits** y, para cada tamaño, usamos dos búferes de recepción, uno de **16 384** y otro de **32 768 muestras**. Guardamos las muestras y, a partir de esas capturas, recalculamos la detección, la BER y la tasa útil. Las 32 768 muestras eran una configuración de captura que podíamos elegir. En ese barrido buscábamos un tamaño que funcionara bien para nuestro enlace, y el máximo que admite el equipo quedó fuera de la prueba.
>
> Primero verificamos **detección y errores de bit** con una carga de prueba conocida. La detección nos dice en cuántas lecturas encontramos la trama. Después, en las tramas que sí encontramos, comparamos los bits recuperados con los que enviamos y calculamos la BER.
>
> Con el búfer de **32 768 muestras** y una ganancia de transmisión de **−10 dB**, encontramos la trama en **50 de 50 lecturas** para los tres tamaños y observamos **cero errores de bit** en los tres. Cuando bajamos la ganancia a **−40 dB**, los tres siguieron en **50 de 50 detecciones**. En los bloques de 768 y 1024 bits seguimos sin observar errores, y con 2048 encontramos **2 errores en 102 400 bits comparados**. Con el búfer más chico vimos una diferencia clara para 2048 bits a −10 dB. Encontramos **33 de 50** con 16 384 muestras y **50 de 50** con 32 768. Eso muestra por qué el tamaño de la ventana importa especialmente cuando la trama es larga.
>
> Después hicimos una prueba distinta. Enviamos un mensaje de **40 000 bits útiles** y medimos cuánto tardábamos en recuperarlo completo. La **tasa útil** es la cantidad de bits del mensaje dividida por el tiempo transcurrido desde la primera transmisión hasta la última lectura de la corrida. Si un paquete se repite, sus datos cuentan una sola vez, pero el tiempo de repetirlo sí entra en la cuenta. Hicimos **tres corridas por condición** y tomamos la **mediana**, es decir, el valor del medio al ordenar las tres tasas.
>
> A −10 dB, el búfer de **32 768 muestras** mejoró la tasa útil mediana en los tres tamaños respecto del búfer de 16 384. Con el búfer grande obtuvimos **58,84 kbit/s con 768 bits**, **87,13 kbit/s con 1024 bits** y **83,40 kbit/s con 2048 bits**. Veamos por qué subir el tamaño ayudó en el primer salto y dejó de mejorar la mediana en el segundo.
>
> Con **768 bits**, cada paquete llevaba hasta **704 bits del mensaje**. Los otros 64 eran los campos de control y de verificación. Para mandar el mensaje completo hicieron falta **57 paquetes en ocho lotes**. Con **1024 bits**, cada paquete llevaba hasta **960 bits útiles**, así que alcanzó con **42 paquetes en seis lotes**. Eso redujo las veces que tuvimos que cargar un nuevo lote y la cantidad de lecturas para completar el mensaje. En las tres corridas pasamos de **18 a 19 lecturas** con 768 bits a **11 a 12** con 1024. Por eso subió la tasa útil.
>
> Con **2048 bits**, bajamos a **21 paquetes**, pero cada trama se hizo más larga. Dentro de la misma ventana de recepción entran menos tramas completas y hay más posibilidades de que una quede cortada en un borde. Si falta un paquete, el receptor tiene que seguir leyendo mientras el lote se repite. En estas pruebas, con 2048 bits hicimos **14, 20 y 24 lecturas** para completar el mensaje. Una corrida llegó a **107,84 kbit/s**, la más rápida de las que estamos comparando, pero la mediana quedó en **83,40 kbit/s**.
>
> Por eso, para el retorno, nos quedamos con **1024 bits por bloque y 32 768 muestras por lectura**. Esa combinación completó las tres corridas, dio la mejor tasa útil mediana entre las que probamos y mantuvo **50 de 50 detecciones con cero errores observados** en el ensayo de carga conocida a las dos ganancias que mostramos.

### Resultados del barrido S2 para acompañar el guion

Búfer de recepción de 32 768 muestras. La detección y los errores corresponden al ensayo de carga conocida. La tasa útil corresponde a las tres corridas de recuperación del mensaje.

| Bloque | Detección a −10 dB | Errores a −10 dB | Detección a −40 dB | Errores a −40 dB | Tasa útil mediana a −10 dB | Tasa útil mediana a −40 dB |
|---|---:|---:|---:|---:|---:|---:|
| 768 bits | 50/50 | 0/38 400 | 50/50 | 0/38 400 | 58,84 kbit/s | 61,73 kbit/s |
| **1024 bits** | **50/50** | **0/51 200** | **50/50** | **0/51 200** | **87,13 kbit/s** | **88,24 kbit/s** |
| 2048 bits | 50/50 | 0/102 400 | 50/50 | 2/102 400 | 83,40 kbit/s | 81,23 kbit/s |

[Resultados del emulador por tamaño de bloque y búfer](../registros/s2_emulador.json)

## Campos del paquete — Cómo volvemos a armar el mensaje

> Hasta acá vimos cómo el receptor encuentra la trama, la sincroniza y decide los bits. En nuestro enlace, cada trama de datos transporta un paquete. El paquete es el bloque que lleva el encabezado, los bits del mensaje y el CRC. La trama incluye además el preámbulo al principio y la guarda al final.
>
> Para volver a armar el archivo, en el encabezado ponemos tres campos. El **número de secuencia** indica la posición del paquete. Si recibimos el paquete 2 y todavía no llegó el 1, podemos guardar el 2 en su lugar y seguir buscando el que falta. La **cantidad total de paquetes** le permite al receptor saber cuándo tiene todas las partes. Y la **cantidad de bits útiles de este paquete** indica cuántos bits pertenecen al mensaje.
>
> Con un paquete de 1024 bits, reservamos 48 bits para el encabezado y 16 para el CRC. Quedan **hasta 960 bits del mensaje por paquete**. El transmisor escribe en el encabezado cuántos bits del mensaje pudo meter en ese paquete. Si quedan al menos 960 bits por enviar, escribe 960. Si quedan menos, escribe esa cantidad y completa con ceros el espacio libre.
>
> Por ejemplo, si el mensaje tiene 2000 bits, los paquetes 0 y 1 llevan 960 bits útiles cada uno. Al paquete 2 le quedan 80 bits del mensaje y se agregan 880 ceros de relleno. El paquete sigue teniendo 1024 bits en total, pero el campo de longitud dice 80. Así el receptor sabe cuántos bits conservar al reconstruir el mensaje.
>
> Usamos **16 bits por campo**. Para el número de secuencia y el total, eso deja margen para el audio, que requiere alrededor de 40 000 paquetes. El campo de longitud solo necesita representar valores hasta 960, así que ahí sobran bits. Usar el mismo ancho en los tres campos nos deja un encabezado fijo de 48 bits, con cada dato en una posición conocida.

## CRC — Cómo verificamos un paquete antes de guardarlo

> Encontrar la trama y leer sus bits todavía nos deja una pregunta. ¿Podemos confiar en el número de paquete y en los datos que llegaron? Antes de transmitir calculamos un **CRC (Cyclic Redundancy Check, verificación por redundancia cíclica)** de 16 bits sobre el encabezado y los datos, incluido el relleno, y lo agregamos al final. Ese valor se obtiene como el resto de una división binaria con un divisor acordado.
>
> El receptor sabe dónde están los 16 bits del CRC dentro del paquete. Repite el cálculo con el encabezado y los datos que acaba de leer, y compara ese resultado con el CRC que recibió al final. Si coinciden, el paquete pasa esa verificación. Si difieren, descarta esa copia porque la combinación de encabezado, datos y CRC es inconsistente.
>
> Por ejemplo, en un mensaje que tiene varios paquetes, el transmisor envía el paquete 2. Si cambia un bit de su número de secuencia y el receptor lee 3, el CRC que calcula a partir de ese encabezado alterado ya no coincide con el que venía al final. El receptor descarta esa copia. El CRC indica que la verificación falló. A partir de ese fallo solo, el receptor no puede localizar el bit alterado ni recuperar el número original. Si más adelante llega bien otra copia del paquete 2, recién ahí la guarda.

## Repetición cíclica por lotes

> Supongamos que tenemos que enviar los paquetes del 0 al 7. El programa arma sus ocho tramas, genera la forma de onda del lote y carga esas muestras en el búfer de transmisión. El SDR tiene activado el modo cíclico, así que, cuando termina de transmitir la trama 7, vuelve automáticamente a la 0.
>
> Mientras el transmisor repite el lote, el programa lee muestras del receptor. Busca tramas en cada captura, verifica el CRC y guarda los paquetes válidos por número de secuencia. Si un paquete ya estaba guardado, la copia repetida no suma otro paquete al archivo.
>
> Supongamos que ya guardamos siete y nos falta el 4. El transmisor sigue pasando por las ocho tramas. La próxima vez que detectamos la del paquete 4 y pasa el CRC, completamos el lote. El mismo programa, que controla tanto la transmisión como la recepción, reemplaza el búfer de transmisión por el lote siguiente. Si llegamos al límite de lecturas y siguen faltando paquetes, el programa avanza y registra que quedaron faltantes. El límite se cuenta en **lecturas del receptor**, porque una lectura puede contener varias tramas o fragmentos de ellas.
>
> Así podemos recuperar el audio exacto aunque algunas copias hayan llegado con errores o ni siquiera se hayan detectado. El costo aparece en el tiempo de envío. Mientras falte un paquete, seguimos transmitiendo el lote entero, incluidas las tramas que el receptor ya guardó. Por eso, recuperar el archivo exacto y medir errores en las copias recibidas son dos resultados distintos.

## Confirmaciones en el enlace rover–orbitador

> En nuestro banco, el mismo programa controla los dos lados. Puede ver qué paquetes guardó el receptor y, cuando completa el lote, cargar el siguiente en el transmisor. Si los dos extremos funcionan de manera independiente y quieren coordinar la recuperación, hace falta que el transmisor reciba algún aviso del otro lado. Una forma de hacerlo es con un **ACK (Acknowledgment, confirmación de recepción)**.
>
> En el enlace entre el rover y el **TGO (Trace Gas Orbiter, Orbitador de Gases Traza)**, el protocolo **Proximity-1** admite un modo confiable en el que el orbitador puede devolver un informe de recepción por el enlace inverso. Por ejemplo, si avisa «ahora espero la trama 4», confirma que recibió en orden hasta la 3. Así el rover puede enviar varias tramas seguidas y recibir una confirmación acumulada.

[Estándar CCSDS Proximity-1, informe de recepción](https://ccsds.org/Pubs/211x0b6e1.pdf#page=41)

## De la forma de onda a la potencia recibida

### De la trama a la forma de onda

> Hasta acá armamos la trama y sabemos qué símbolos queremos transmitir. En el retorno usamos **QPSK (Quadrature Phase Shift Keying, modulación por desplazamiento de fase en cuadratura)**, así que cada par de bits del bloque se convierte en un símbolo de la constelación. El preámbulo también usa símbolos de esa constelación, elegidos de antemano para que el receptor pueda reconocerlos.
>
> Ahora hay que convertir esa lista de símbolos en una señal. En nuestro caso trabajamos con **ocho muestras por símbolo**. Ponemos cada símbolo en la primera posición de su grupo de ocho y completamos las otras siete posiciones con ceros. Esa es una secuencia intermedia. Cuando la pasamos por el filtro **RRC (Root Raised Cosine, raíz de coseno alzado)**, cada símbolo genera su propio pulso. Los pulsos de símbolos vecinos se superponen y se suman, así que entre un símbolo y el siguiente también hay muestras con señal. El resultado es la **forma de onda digital** que vamos a entregar al equipo.
>
> Cada muestra de esa forma de onda tiene dos componentes, **I y Q (In-phase y Quadrature, en fase y en cuadratura)**. Juntas describen la amplitud y la fase de una misma señal. En la simulación trabajábamos con esos valores en punto flotante. Para cargar la señal al Pluto+ hay que decidir **cuántas cuentas del conversor** le vamos a asignar a cada muestra. Ahí aparece el problema del pico.

### Por qué normalizamos y para qué sirve el backoff

> Al sumar los pulsos para formar la señal, el pico puede variar según los símbolos que estemos transmitiendo. Normalizamos para que el nivel que le entregamos al equipo dependa de la escala que elegimos y del *backoff* que configuramos. Buscamos el mayor valor absoluto entre I y Q (In-phase y Quadrature, componentes en fase y en cuadratura) y dividimos todas las muestras por ese mismo valor. Así conservamos la forma de la señal y dejamos todas las componentes entre −1 y 1. Elegimos 1 porque es una referencia cómoda: representa el 100 % de la amplitud digital que decidimos usar. Después, al multiplicar la señal por una cantidad de cuentas, sabemos que su mayor pico por componente va a llegar a ese valor.
>
> ¿Qué pasaría si multiplicáramos directamente por 16 384 sin mirar el pico? Un lote con pico 1,25 pediría **20 480 cuentas**. Si el transmisor lo recorta, deforma la forma de onda. Otro lote con pico 0,5 quedaría en **8192 cuentas**. Eso representa la mitad de la amplitud y un cuarto de la potencia respecto de llevar ese mismo lote a 16 384 cuentas, con la ganancia fija. Normalizar nos permite elegir el nivel de manera predecible. En el envío por lotes aplicamos un solo factor a todo el lote para conservar las proporciones entre sus tramas.
>
> Para entregar las muestras al Pluto+, usamos cuentas, que son los valores numéricos que recibe el conversor digital-analógico. Un pico normalizado de 1 se convierte en **16 384 cuentas** con *backoff* de 0 dB. El *backoff* es el margen que dejamos respecto de esa referencia digital. Con −6 dB usamos unas 8200 cuentas de pico, aproximadamente la mitad de la amplitud y un cuarto de la potencia si todo lo demás se mantiene fijo. La ganancia de transmisión es otro ajuste y actúa en la etapa de radiofrecuencia.
>
> La normalización ya deja el pico dentro del rango digital previsto al aplicar la escala de referencia. Con 0 dB de *backoff* usamos todo ese rango por componente. El *backoff* nos permite dejar margen si lo necesitamos. Por ejemplo, aunque las muestras estén dentro del rango del transmisor, una señal fuerte combinada con una ganancia de recepción alta puede saturar el conversor del receptor. Podemos aplicar un *backoff* más negativo para transmitir menos potencia. Si el exceso de nivel está solo en el receptor, también podemos bajar su ganancia. En el barrido, bajar el nivel de transmisión cerca del límite hizo que aparecieran más errores, así que usamos 0 dB de *backoff* en la condición ensayada en que los niveles quedaron dentro de rango.

### Presupuesto de enlace

$$
P_{\mathrm{TX}}=P_{\mathrm{ref}}+G_{\mathrm{TX}}+B+F_{\mathrm{forma}},
\qquad P_{\mathrm{RX}}=P_{\mathrm{TX}}-L_{\mathrm{enlace}}.
$$

> La **potencia de referencia** es la potencia que entrega la radio con un tono complejo a fondo de escala, con ganancia de transmisión y *backoff* en 0 dB. En ese tono, I y Q dibujan un círculo de radio constante y llevamos ese radio a la amplitud digital máxima de referencia. En nuestro modelo usamos los **7 dBm típicos** que publica Analog Devices para el Pluto. Con las capturas por aire se calibró el efecto combinado de esa referencia y la pérdida del enlace. Para conocer ambos valores de forma independiente haría falta medir la potencia a la salida de nuestro transmisor por separado.
>
> El **factor de forma**, en cambio, sale de las muestras que generamos. El código toma la trama normalizada, separa el tramo activo, que incluye el preámbulo y el bloque modulado, y promedia $I[n]^2+Q[n]^2$ durante ese tramo. El tono complejo de referencia $e^{j\theta}$ tiene módulo 1 y potencia normalizada 1. Para la trama de referencia, la potencia media salió aproximadamente 0,842 veces la del tono. Al aplicar $10\log_{10}(0{,}842)$ da aproximadamente **−0,75 dB**. Ese término convierte la referencia del tono en una estimación de la potencia media de nuestra forma de onda.
>
> Con 7 dBm de referencia, −10 dB de ganancia de transmisión, 0 dB de *backoff* y −0,75 dB de factor de forma, estimamos **−3,75 dBm de potencia activa transmitida**. Si restamos los **65,17 dB de pérdida efectiva** que usa el emulador calibrado a 915 MHz, quedan **−68,92 dBm en la entrada del receptor**. Recién después actúa la ganancia de recepción, que ajusta el nivel de señal y ruido para presentar las muestras al conversor analógico-digital.

[Ficha del ADALM-PLUTO](https://www.analog.com/media/en/news-marketing-collateral/product-highlight/ADALM-PLUTO-Product-Highlight.pdf#page=2)

### Piso de ruido en el receptor

> Con la potencia de entrada estimada, ahora queremos saber cuánto ruido tiene que soportar el receptor. Apagamos el transmisor y medimos el ruido en las muestras del Pluto+. En QPSK, con 60 dB de ganancia de recepción y un muestreo de 8,192 millones de muestras por segundo, vimos **−40,34 dBFS (decibeles respecto de fondo de escala)**. Con la misma configuración, el emulador calibrado dio **−40,36 dBFS**. El modelo usó esa captura como referencia de calibración.
>
> La foto del analizador de espectro la mostramos al explicar el montaje del banco. Ahí la traza que vimos cerca de **−99 dBm** corresponde a la potencia indicada por el analizador con un **RBW (Resolution Bandwidth, ancho de banda de resolución)** de 300 kHz. Las cifras del Pluto+ describen la potencia de las muestras de ruido respecto de la escala de su conversor.

[Comparación del ruido del banco y del emulador](../registros/sim_vs_real/tabla_sim-medido.md#piso-de-ruido)

### Backoff en el emulador y en el banco físico

> A −10 dB de ganancia de transmisión, para *backoff* de 0, −3 y −6 dB, ambos ensayos detectaron todas las tramas de prueba y no observaron errores. Al bajar la ganancia de transmisión a −40 dB, queda menos margen y aparece la diferencia de la tabla. En el emulador, cada punto reúne tres ensayos de 50 lecturas con distintas semillas del canal. En el banco, cada punto corresponde a un ensayo de 50 lecturas. Para comparar detección miramos las proporciones y mostramos también los conteos.

| Backoff a −40 dB de ganancia TX | Detección emulador | BER emulador | Detección banco | BER banco |
|---|---:|---:|---:|---:|
| 0 dB | 150/150 (100 %) | $9{,}1\times10^{-5}$ | 50/50 (100 %) | $3{,}7\times10^{-4}$ |
| −3 dB | 150/150 (100 %) | $3{,}7\times10^{-3}$ | 48/50 (96 %) | $1{,}1\times10^{-2}$ |
| −6 dB | 141/150 (94 %) | $2{,}8\times10^{-2}$ | 40/50 (80 %) | $7{,}1\times10^{-2}$ |

> En los dos entornos, al reducir todavía más la potencia cerca del límite, aumentan los errores y finalmente cae la detección. El banco mostró una degradación mayor. En el emulador también verificamos que −40 dB de ganancia y −3 dB de *backoff* dieron el mismo resultado que −43 dB de ganancia y 0 dB de *backoff*. Son dos formas distintas de ajustar la señal que, en el modelo y para esa condición, producen la misma reducción de potencia.

[Resultados del emulador](../registros/s7_emulador.json) · [Cálculo del presupuesto de enlace](../../src/cda/sdr/radio.py)

## EVM — Qué tan lejos cayó el símbolo recibido

> Ya vimos cuánta potencia llega y cuánto ruido hay. Ahora queremos ver **qué efecto tiene eso sobre los símbolos que recibe el demodulador**. En la constelación QPSK, cada símbolo ideal tiene una posición definida. Después de corregir la frecuencia y la fase, las muestras recibidas forman nubes alrededor de esos puntos. La **EVM (Error Vector Magnitude, magnitud del vector de error)** mide qué tan separados quedan los símbolos recibidos de sus puntos de referencia.
>
> Pensemos en el punto ideal de 45°, con coordenadas aproximadamente (0,707; 0,707). Si el receptor obtiene (0,607; 0,707), la componente vertical coincide y la horizontal queda desplazada 0,1. La flecha que va desde el punto ideal al recibido es el vector de error. En este caso mide 0,1. Como el punto ideal está a distancia 1 del origen, para ese único símbolo el error relativo es del 10 %. Para medir una trama completa elevamos al cuadrado las distancias, las promediamos y sacamos la raíz. Así obtenemos la **EVM RMS (Root Mean Square, valor cuadrático medio)**.
>
> La energía normalizada del símbolo ideal vale 1 por cómo elegimos las coordenadas de QPSK. En cada punto, I y Q valen ±1/√2, así que la suma de sus cuadrados es 1/2 + 1/2 = 1. Esta normalización define la escala de la constelación y es independiente de la normalización del pico de la forma de onda para pasarla a cuentas. En el ejemplo, el desplazamiento de 0,1 tiene una energía de 0,01 respecto del símbolo de energía 1. Por eso una EVM del 10 % equivale al 1 % de energía de error relativa a la señal. Al elevar la EVM al cuadrado deshacemos la raíz del valor cuadrático medio y recuperamos esa relación de energías.
>
> Medimos la EVM sobre los símbolos ya corregidos. Para cada uno, tomamos como referencia el punto de constelación que decidió el receptor. Así podemos medir la dispersión aunque el receptor desconozca el contenido del mensaje. Una EVM más baja indica que los símbolos quedaron más cerca de los puntos ideales elegidos. Si un símbolo cae cerca de un punto de otro cuadrante, esa distancia puede ser pequeña aunque los bits decididos sean incorrectos. En la trama de prueba también tenemos los bits originales, así que usamos la BER para verificar por separado cuántas decisiones fueron correctas.
>
> Usamos el mismo cálculo del receptor para los datos del emulador y las capturas por aire del banco. El informe comparativo presenta (E_b/N_0) estimado a partir de la EVM en ambos casos.

[Implementación del receptor](../../src/cda/sdr/receptor.py) · [Comparación del emulador y del banco físico](../registros/sim_vs_real/tabla_sim-medido.md)

## Estimación de E_b/N_0 a partir de la EVM

> Usamos la EVM para estimar \(E_b/N_0\) porque, cuando domina el ruido, la energía del desplazamiento de los símbolos representa la energía del ruido a la salida del filtro receptor. Al elevar la EVM al cuadrado obtenemos la energía de error relativa a la energía del símbolo. Invertimos esa relación para estimar \(E_s/N_0\) y dividimos por dos, porque en QPSK cada símbolo lleva dos bits.
>
> Por ejemplo, una EVM del 10 % equivale a 0,10. Al cuadrado da 0,01. Invertimos y obtenemos \(E_s/N_0\approx 100\). Al dividir por dos, \(E_b/N_0\approx 50\) en escala lineal, o unos **17 dB**.
>
> La relación es la que se obtiene en el modelo de ruido aditivo blanco gaussiano cuando conocemos los símbolos de referencia. En el banco pueden intervenir otros efectos, como un error de fase residual o la distorsión, así que reportamos el valor como **\(E_b/N_0\) estimado a partir de la EVM**. Además, como el receptor usa el punto que decidió, cuando hay muchas decisiones equivocadas esa distancia puede quedar más chica y la estimación puede ser demasiado optimista. Con la carga de prueba conocida verificamos aparte cuántos bits llegaron mal.

[Interpretación de EVM](https://www.keysight.com/content/dam/keysight/en/doc/gate/application-notes/5989-3144.pdf#page=5) · [Conversión implementada en el receptor](../../src/cda/sdr/receptor.py)

## Estimación de E_b/N_0 a partir de las potencias

> La segunda estimación parte de las muestras del receptor. Con el transmisor apagado medimos la potencia de ruido, \(P_\mathrm{off}\). Con el transmisor encendido medimos la potencia de señal más ruido, \(P_\mathrm{on}\). Al restarlas en escala lineal obtenemos la potencia media de la señal en la captura. La guarda ocupa parte de esa captura, así que dividimos por el factor de actividad \(a\), que en el cálculo sale del cociente entre la potencia media de la forma de onda completa y la del tramo activo. Así estimamos la potencia de señal durante el tramo activo.

$$
P_{\mathrm{señal,activa}}=\frac{P_\mathrm{on}-P_\mathrm{off}}{a}.
$$

> La potencia de señal mide cuánta energía recibimos por segundo. Si en ese segundo transmitimos \(R_b\) bits, al dividir por \(R_b\) obtenemos la energía por bit \(E_b\). Para estimar \(N_0\), que es la densidad espectral de potencia de ruido, dividimos la potencia total de ruido por el ancho de banda que toma el cálculo. En nuestras muestras complejas de banda base usamos \(f_s\) como ese ancho de banda y suponemos que el ruido es aproximadamente blanco en esa banda.

$$
E_b=\frac{P_{\mathrm{señal,activa}}}{R_b},
\qquad
N_0\approx\frac{P_\mathrm{off}}{f_s}.
$$

> Ahora reemplazamos las dos expresiones. Dividir por \(P_\mathrm{off}/f_s\) es lo mismo que multiplicar por \(f_s/P_\mathrm{off}\). Así aparece el cociente \(f_s/R_b\) en la fórmula del proyecto.

$$
\frac{E_b}{N_0}
\approx\frac{P_{\mathrm{señal,activa}}/R_b}{P_\mathrm{off}/f_s}
=\frac{P_{\mathrm{señal,activa}}}{P_\mathrm{off}}\frac{f_s}{R_b}
=\frac{P_\mathrm{on}-P_\mathrm{off}}{a\,P_\mathrm{off}}\frac{f_s}{R_b}.
$$

> En el retorno, \(f_s=8{,}192\) millones de muestras por segundo y \(R_b=2{,}048\) millones de bits por segundo, así que el cociente vale cuatro muestras por bit. Si la señal activa tiene diez veces la potencia del ruido, \(E_b/N_0\) da \(10\times4=40\) en escala lineal, o aproximadamente **16 dB**.
>
> Con la estimación por potencia miramos el nivel de señal y ruido en las muestras. Con la estimación por EVM miramos cómo terminó quedando la constelación después de procesarlas. Por ejemplo, en el banco a −40 dB de ganancia de transmisión obtuvimos **9,5 dB por potencia** y **7,5 dB por EVM**.

[Cálculo por potencia](../../src/cda/sdr/puesta_en_marcha.py) · [Comparación del banco y el emulador](../registros/sim_vs_real/tabla_sim-medido.md)

## Cómo leer la curva de BER frente a E_b/N_0

> Cuando hacemos el barrido, lo que cambiamos directamente es la **ganancia de transmisión**. Pero una misma ganancia puede dar condiciones distintas si cambia la distancia, las antenas o el ruido del receptor. Para comparar la simulación, el emulador y el banco usamos en el eje horizontal **\(E_b/N_0\)**, que expresa cuánta energía llega por bit respecto del ruido. En el eje vertical ponemos la **BER**, la proporción de bits que decidimos mal.
>
> Por ejemplo, dos pruebas a −40 dB de ganancia pueden quedar en puntos distintos del eje horizontal si a un receptor le llega una señal más débil. Si dos ensayos quedan al mismo \(E_b/N_0\), podemos comparar qué BER dio cada uno en condiciones de señal y ruido equivalentes según esa estimación. Si las curvas se separan, podemos revisar qué efectos del enlace o de la recepción explican la diferencia.
>
> En el banco y el emulador calculamos la BER sobre las **tramas que pudimos detectar**. Si empeora el enlace y encontramos menos tramas, también mostramos la tasa de detección. Así podemos decir si falló la búsqueda de tramas, si falló la lectura de los bits que sí recuperamos, o si ocurrieron las dos cosas.

### Cómo mostramos un ensayo sin errores observados

> Si comparamos 51 200 bits y no encontramos ningún error, la BER observada es cero. Como el cero no se puede dibujar en un eje logarítmico, en el banco virtual marcamos ese ensayo con un triángulo en \(1/N\). Acá da aproximadamente \(1{,}95\times 10^{-5}\), que sería la BER observada si hubiéramos encontrado un solo error. La altura marca la resolución del conteo, y el triángulo identifica el ensayo con cero errores.
>
> En esta presentación, reservamos el intervalo de Wilson para la primera etapa de simulación. Para el emulador SDR y el banco físico mostramos los errores observados, el número de bits comparados y la tasa de detección de tramas.

## Cómo se degrada el retorno al bajar la ganancia

| Ganancia de transmisión | Banco físico | Emulador calibrado |
|---|---|---|
| −35 dB | 50/50 tramas detectadas, 0 errores en 51 200 bits | 20/20 tramas detectadas, 0 errores en 20 480 bits |
| −40 dB | 50/50 tramas detectadas, 18 errores en 51 200 bits | 20/20 tramas detectadas, 2 errores en 20 480 bits |
| −45 dB | 41/50 tramas detectadas, 1406 errores en 41 984 bits | 19/20 tramas detectadas, 315 errores en 19 456 bits |

> Acá se ve por qué mostramos la detección y la BER juntas. A −35 dB encontramos todas las tramas de prueba y no observamos errores. A −40 dB todavía encontramos todas, pero ya aparecen bits equivocados. Y a −45 dB ocurren las dos cosas. Dejamos de detectar algunas tramas y, entre las que sí encontramos, se equivocan más bits.
>
> El emulador reproduce ese orden de deterioro. Al mismo tiempo, a −45 dB el banco detectó el **82 %** de las tramas y el emulador el **95 %**. En esa condición, el modelo mostró un enlace que funcionaba mejor que el físico. Eso nos permite explicar qué comportamiento anticipó el emulador y qué diferencia encontramos al medirlo en el banco.

[Barrido del banco físico y del emulador](../registros/sim_vs_real/tabla_sim-medido.md) · [Resultados del emulador calibrado](../registros/sim_vs_real/resultados_sim-medido.json)

## Recuperación del audio completo en el emulador y en el banco físico

> Hasta acá probamos los parámetros por separado. Para enviar el audio completo usamos la configuración de trabajo que nos dejaron esos ensayos. En el retorno usamos QPSK, bloques de **1024 bits**, un búfer de recepción de **32 768 muestras** y lotes de **ocho tramas**. Mantuvimos la guarda de **64 símbolos** y transmitimos a **915 MHz**, con **−10 dB de ganancia de transmisión**, **60 dB de ganancia de recepción** y **0 dB de backoff**.
>
> Elegimos el tamaño de bloque y de búfer a partir de la comparación de detección y tasa útil. Para el audio completo usamos −10 dB porque queríamos verificar la recuperación de punta a punta con margen de enlace. La búsqueda de cuánta potencia podíamos bajar la hicimos aparte con el barrido de ganancia.
>
> Con esa configuración y el mismo mensaje de entrada hicimos la comparación entre el emulador calibrado y el banco físico. Probamos un recorte de diez segundos, de **2 560 000 bits**, y el audio completo, de aproximadamente 150 segundos y **38 412 784 bits**.

| Duración del audio | Entorno | Paquetes recuperados | Lecturas del receptor | Rechazos de CRC | Diferencias de bit en el mensaje final |
|---|---|---:|---:|---:|---:|
| 10 s | Emulador calibrado | 2667/2667 | 1057 | 7 | 0 |
| 10 s | Banco físico | 2667/2667 | 675 | 2 | 0 |
| ≈150 s | Emulador calibrado | 40 014/40 014 | 15 690 | 106 | 0 |
| ≈150 s | Banco físico | 40 014/40 014 | 10 506 | 72 | 0 |

| Duración del audio | Tiempo de ejecución del emulador | Tiempo registrado en el banco físico |
|---|---:|---:|
| 10 s | 27,8 s | 30,9 s |
| ≈150 s | 6 min 11,8 s | 8 min 21,2 s |

> En el audio completo, el emulador recuperó los **40 014 paquetes** y el mensaje final coincidió bit por bit con el enviado. Durante el proceso hubo **106 detecciones descartadas por CRC** y se necesitaron **15 690 lecturas**. La repetición cíclica permitió reunir todos los paquetes válidos aunque se descartaran candidatos durante la recepción.
>
> En el banco físico también recuperamos los **40 014 paquetes** sin diferencias en el mensaje final. Hubo **72 detecciones descartadas por CRC** y **10 506 lecturas**. Entonces verificamos dos cosas. En ambos entornos pudimos reconstruir el mensaje completo, y al emulador le hicieron falta casi **50 % más lecturas** en esa corrida. Comparamos las lecturas en ambos entornos porque el tiempo de ejecución del emulador mide el procesamiento en la computadora, mientras que el tiempo del banco incluye la transmisión y la captura por radio.
>
> Al reproducir el resultado, la referencia es el audio preparado para transmitir, que ya pasó por el remuestreo y la cuantización. La igualdad bit a bit verifica qué pasó durante el envío. Para evaluar la fidelidad respecto del WAV original de 48 kHz tenemos que incluir también esas etapas de la fuente.
>
> Frente al original de 48 kHz, la relación entre la energía del audio de referencia y la energía de la diferencia fue **67,06 dB** en la cadena completa. El remuestreo de 48 a 16 y de vuelta a 48 kHz, evaluado por separado, dio **67,13 dB**. Eso indica que, para este audio, el remuestreo explica la mayor parte de la diferencia con el original.

[Emulador, 10 s](../registros/recuperado/comparacion_audio_10s/20261216_184629_audio_sim-medido/resumen.json) · [Emulador, audio completo](../registros/recuperado/comparacion_audio_completo/20261216_184628_audio_sim-medido/resumen.json) · [Banco, 10 s](../registros/recuperado/20261214_214900_audio_hw/resumen.json) · [Banco, audio completo](../registros/recuperado/20261214_214944_audio_hw/resumen.json)

[Fidelidad de punta a punta](../registros/recuperado/20261214_214944_audio_hw/error_punta_a_punta.json)

### Por qué el envío dura más que el audio

> Los **150 segundos** describen cuánto tarda en reproducirse el audio. Lo que enviamos es un archivo de **38,4 millones de bits**. A la tasa bruta de radio de **2,048 Mbit/s**, esos bits útiles ocuparían unos **19 segundos** si pudieran salir seguidos. Si contamos el preámbulo, el encabezado, el CRC, la guarda y la cola del filtro, una sola pasada continua por las 40 014 formas de onda duraría unos **26,5 segundos**. Esa es una referencia para entender cuánto ocupa la señal en el aire.
>
> En el ensayo mandamos el archivo en **5002 lotes**. Para cada lote, el programa arma las tramas, carga el búfer de transmisión y deja que se repita mientras lee muestras, detecta y valida paquetes. Al cambiar de lote, vuelve a preparar el búfer y descarta las primeras lecturas para dejar atrás las muestras anteriores. El reloj del ensayo incluye ese trabajo. En el emulador dio **6 min 11,8 s**, con muestras generadas por software. En el banco dio **8 min 21,2 s**, con muestras capturadas y transferidas desde el Pluto+. El banco necesitó menos lecturas, pero el tiempo total también depende de cómo se generan o se obtienen las muestras y del trabajo de procesamiento y control. Ese cronómetro no separa cuánto costó cada etapa.
>
> ¿Qué pasa si cambiamos la tasa de símbolos? Con ocho muestras por símbolo, la tasa de símbolos es $R_s=f_s/8$. Si duplicáramos $f_s$ y mantuviéramos esas ocho muestras, duplicaríamos la tasa de símbolos y cada trama duraría la mitad en el aire. Como dejamos fijo el factor de caída del filtro en 0,35, también se duplicaría el ancho espectral nominal de la señal modulada. Si bajáramos $f_s$ a la mitad, las tramas durarían el doble y el ancho se reduciría a la mitad. En cambio, si duplicáramos $f_s$ y también las muestras por símbolo, estaríamos tomando más muestras de cada pulso y la tasa de símbolos quedaría igual.
>
> Hay otro efecto. A igual potencia recibida y densidad de ruido, si mandamos el doble de bits por segundo, queda la mitad de energía por bit y perdemos unos 3 dB de $E_b/N_0$. Si bajamos la tasa a la mitad, ganamos esos 3 dB, pero la señal tarda más en pasar. Subir la tasa puede ahorrar tiempo en el aire. Para saber cuánto mejora el envío completo habría que repetir la prueba, porque el ancho de banda disponible, la detección, las repeticiones y el procesamiento del receptor también cuentan.

| Caso con 8 muestras/símbolo | Frecuencia de muestreo | Tasa de símbolos | Ancho espectral nominal con factor de caída 0,35 | Una pasada por todas las tramas |
|---|---:|---:|---:|---:|
| Mitad de la tasa | 4,096 Mmuestras/s | 0,512 Msímbolos/s | 0,69 MHz | ≈53 s |
| Configuración probada | 8,192 Mmuestras/s | 1,024 Msímbolos/s | 1,38 MHz | ≈26,5 s |
| Doble de la tasa | 16,384 Mmuestras/s | 2,048 Msímbolos/s | 2,76 MHz | ≈13,25 s |

Los valores de mitad y doble son cálculos teóricos para una pasada continua a partir de la configuración probada.

[Transmisión por lotes](../../src/cda/sdr/enlace.py)

## Enlace de ida — Cómo encuentra el receptor el comienzo del texto

> En el retorno usamos QPSK para el audio. En el enlace de ida usamos Manchester con portadora residual para el texto. Se mantiene la pregunta que apareció con el audio. El receptor captura muestras continuamente y necesita saber dónde empieza la trama. La diferencia es que en Manchester ya dejamos una portadora residual que podemos usar como referencia de frecuencia y fase. Como esa portadora está presente a lo largo de la señal, todavía necesitamos un patrón que marque una posición dentro de ella.

### Qué conservamos del laboratorio y qué cambió en el SDR

> Del primer laboratorio traemos el texto convertido a bits y acondicionado. El mensaje tiene **225 bytes**, o **1800 bits**. La lógica de entrega es la misma que usamos con el audio. Armamos paquetes con número de secuencia, total, longitud útil y CRC. Después generamos la forma de onda y cargamos el búfer cíclico.
>
> Para representar los bits usamos **Manchester**, con la convención del laboratorio. Para un 1 mandamos una mitad positiva y después una negativa. Para un 0 invertimos ese orden. Conservamos la tasa de **32 kbit/s**, el conformado RRC con factor de caída **0,35** y una longitud de **seis mitades de bit**. Agregamos a I la portadora residual y en Q colocamos los datos, con el ángulo de modulación de **60°** que veníamos usando. Así queda una referencia que el receptor puede seguir además de la componente que transporta el texto.
>
> En simulación usábamos 8 muestras por mitad. A 32 kbit/s eso da **512 000 muestras por segundo**, por debajo de la frecuencia admitida en la configuración del equipo. Para superar los **2,083 millones de muestras por segundo** sin depender de cargar el filtro adicional de decimación y mantener la grilla del laboratorio, elegimos un múltiplo de ocho. Con 32 muestras por mitad llegábamos a 2,048 millones. Con **40 muestras por mitad** llegamos a **2,56 millones**. Cada bit queda representado por **80 muestras** y sigue durando lo mismo. En el caso de estudio usábamos **437,1 MHz** para la ida. En el banco hicimos la prueba a **915 MHz**.

[Parámetros de los dos enlaces](../../src/cda/sdr/parametros.py)

### Por qué el búfer del texto es más grande

> Con 2048 bits por bloque y 64 bits de control y verificación tenemos **1984 bits útiles por paquete**. El texto de 1800 bits entra en un solo paquete con 184 posiciones de relleno. Sin embargo, la trama completa tiene 2136 bits al contar el preámbulo. Con 80 muestras por bit, una trama ocupa **170 880 muestras**. El texto necesita menos paquetes que el audio, pero una trama Manchester ocupa más muestras que una de QPSK.
>
> Probamos búferes de **262 144 y 524 288 muestras**. Con el chico, una trama entra si empieza suficientemente cerca del comienzo de la lectura. Si la captura arranca cerca del final de una trama, puede contener el final de esa y solo una parte de la siguiente. Con el búfer grande aumenta el tramo disponible para buscar tramas completas.

| Búfer de recepción, a −10 dB | Detección en el emulador | Detección en el banco |
|---|---:|---:|
| 262 144 muestras | 29/50 | 27/50 |
| 524 288 muestras | 50/50 | 50/50 |

[Ensayo de detección en el emulador](../registros/s2_forward_emulador.json)

### Por qué usamos filtrado circular en el transmisor

> Como el Pluto+ repite el búfer, el final de una vuelta y el principio de la siguiente son consecutivos. Imaginemos que, en la primera muestra de la nueva vuelta, el primer pulso aporta 0,6 y la cola del último pulso de la vuelta anterior todavía aporta 0,3. La forma de onda continua tiene que sumar ambos y dar 0,9. Si filtráramos cada vuelta como si antes hubiera silencio y guardáramos solo ese tramo, esa muestra quedaría en 0,6.
>
> El filtrado circular incorpora al principio del búfer la contribución de los pulsos del final. En el retorno dejamos una guarda de ceros para dar margen a las colas entre tramas. En el *forward* generamos un flujo Manchester con portadora residual continua. Al conformar los pulsos teniendo en cuenta la repetición, la unión entre vueltas conserva esa continuidad.

### Qué son idle y ASM

> En Proximity-1, los datos de **idle** son un patrón conocido que se transmite cuando no hay una unidad de datos lista para enviar, para mantener la continuidad del flujo y ayudar a sostener la sincronización. Es una secuencia de bits que se modula y se transmite por radio. En nuestro diseño tomamos el patrón hexadecimal `352EF853`, de 32 bits, y lo repetimos dos veces al comienzo de cada trama. Así quedan **64 bits conocidos** delante del marcador.
>
> El **ASM (Attached Synchronization Marker, marcador de sincronización adjunto)** es una palabra fija de **24 bits**, `FAF320` en hexadecimal, que señala el comienzo de la unidad transmitida. En nuestra trama va inmediatamente antes del bloque modulado de 2048 bits. El idle aporta una secuencia conocida más larga para reconocer la zona. El final del ASM fija el límite a partir del cual vienen los datos que queremos leer.

### Cómo lo busca el receptor

> Antes de estimar la portadora, quitamos la componente continua restando el promedio de la captura. Si transmitiéramos y sintonizáramos a la misma frecuencia de 915 MHz, la portadora útil aparecería cerca de 0 Hz en banda base. Si se viera como una secuencia constante de valores 0,5, al restar el promedio 0,5 la borraríamos junto con el desplazamiento constante del equipo.
>
> Por eso sintonizamos el receptor a **914,8 MHz**. La transmisión sigue a 915 MHz, pero la portadora aparece a **200 kHz** en las muestras y gira en el plano I–Q. A lo largo de una vuelta, sus valores se cancelan al promediarlos. Así podemos quitar la continua primero y bajar los 200 kHz en software después. Ese orden deja disponible la portadora residual como referencia de frecuencia y de fase.
>
> Primero usamos la portadora residual para corregir la frecuencia y orientar la fase de la señal. En nuestro banco, después de sintonizar el receptor, esperamos ver la línea de portadora a 200 kHz. Si aparece a 200,6 kHz, observamos un corrimiento de 600 Hz y lo compensamos. Después, para estimar la fase, promediamos varios bits. Las mitades Manchester tienen signos opuestos y sus contribuciones tienden a cancelarse. La portadora queda en el promedio y su ángulo nos indica cuánto girar la señal. Si apunta a 25° respecto del eje I, giramos las muestras −25° para orientar la portadora en I y los datos en Q.
>
> Una vez corregida la señal buscamos el preámbulo en la componente que lleva los datos Manchester. El receptor tiene una copia de los **88 bits conocidos**, desde el comienzo del idle hasta el final del ASM, y genera la forma de onda Manchester que corresponde a esos bits. Filtra tanto la señal recibida como la plantilla en la banda de datos y las compara en distintas posiciones mediante **correlación cruzada normalizada**. Cuando aparece un pico que supera el umbral, esa posición marca el comienzo del preámbulo. Como conocemos sus 88 bits, sabemos dónde termina y en qué momento empezar a leer el bloque.
>
> Usamos juntos el idle y el ASM porque buscar una coincidencia con 88 bits conocidos ayuda a distinguir el preámbulo de una coincidencia casual dentro de los datos. La repetición del idle forma parte de la plantilla, y el ASM le da una terminación identificable. En nuestra implementación el receptor busca el conjunto de una sola vez.

### Por qué en el audio usamos STF y LTF

> En el retorno QPSK usamos el **STF (Short Training Field, campo de entrenamiento corto)** y el **LTF (Long Training Field, campo de entrenamiento largo)**. El STF repetido nos da una pista para detectar la trama y estimar el corrimiento de frecuencia. El LTF conocido permite ajustar el tiempo y afinar la corrección que necesita el receptor. En la ida, la portadora residual ya nos da una referencia de frecuencia y fase. Usamos entonces el idle y el ASM como referencia temporal para encontrar y alinear la trama. En ambos enlaces buscamos una estructura conocida, y elegimos esa estructura según qué referencias tiene disponibles cada receptor.

[Idle en Proximity-1](https://ccsds.org/Pubs/211x2b3.pdf#page=22) · [ASM en Proximity-1](https://ccsds.org/Pubs/211x2b3.pdf#page=20) · [Detector Manchester](../../src/cda/sdr/manchester.py)

## Recuperación del texto en el emulador y el banco físico

> Una vez que el receptor encuentra el preámbulo, ya sabe dónde tomar las dos mitades de cada bit. El filtro acoplado compara esas dos mitades con la forma del pulso Manchester. Si la primera es positiva y la segunda negativa, la salida de la comparación es positiva y decidimos un 1. Si llegan en el orden inverso, la salida es negativa y decidimos un 0.
>
> Con esos bits reconstruimos el paquete, verificamos el CRC y leemos la longitud útil. El bloque tenía 2048 bits, pero el encabezado indicaba que **1800 pertenecían al texto**. Entonces quitamos el relleno, deshacemos el acondicionamiento y agrupamos los bits de a ocho para recuperar los **225 bytes** del mensaje.
>
> Con los mismos ajustes de radio, tanto el emulador como el banco recuperaron **un paquete de uno en una lectura de búsqueda**, sin rechazos por CRC. El texto final coincidió byte por byte con el original. El tiempo registrado fue **0,55 segundos en el emulador** y **1,22 segundos en el banco físico**.
>
> Una trama Manchester dura **66,75 milisegundos en el aire**, pero una lectura del búfer de 524 288 muestras abarca **204,8 milisegundos de señal**. Además, el tiempo total incluye armar y cargar el búfer, descartar las primeras capturas y procesar la lectura. Por eso llegar en una sola lectura de búsqueda todavía puede tomar más que transmitir una sola trama.

[Resultado del emulador](../registros/recuperado/comparacion_texto/20261216_190535_texto_sim-medido/resumen.json) · [Resultado del banco](../registros/recuperado/20261214_214850_texto_hw/resumen.json)

## Comparación y conclusiones

> En los laboratorios comparamos el receptor con la teoría bajo ruido controlado. Por ejemplo, a 8 dB de E_b/N_0 en QPSK obtuvimos 214 errores en 1 048 576 bits, una BER de 2,04 × 10⁻⁴, frente a 1,91 × 10⁻⁴ de la teoría.
>
> En el emulador estudiamos la detección de trama, la sincronización, la longitud de captura y los reintentos. En el banco verificamos la entrega por radio. En el retorno a −45 dB de ganancia TX, el emulador detectó 19 de 20 tramas y el equipo físico 41 de 50. En la ida, al ampliar el búfer los dos pasaron a detectar las 50 lecturas de su ensayo.
>
> El audio se recuperó sin diferencias en 40 014 paquetes tanto en el emulador como en el banco. El emulador necesitó 15 690 lecturas frente a 10 506 del banco. El texto se recuperó exacto en un solo paquete en ambos casos. La repetición cíclica y el CRC permitieron completar el mensaje a costa de tiempo de entrega. Por eso, para evaluar el enlace, mostramos la detección y los errores de las copias junto con la integridad y el tiempo del mensaje final.

[Comparación del banco y el emulador](../registros/sim_vs_real/tabla_sim-medido.md)
