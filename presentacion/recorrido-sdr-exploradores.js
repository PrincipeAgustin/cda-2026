"use strict";

// Captura didáctica: la trama sí usa los intervalos del receptor.
// Los datos, el ruido y los símbolos de entrenamiento son ilustrativos.
const SDR_FS = 8_192_000;
const SDR_D = 16;
const SDR_W = 128;
const SDR_UMBRAL = .5;
const SDR_MIN_TRAMO = 48;
const SDR_STF_INICIO = 250;
const SDR_LTF_INICIO = SDR_STF_INICIO + 256;
let sdrTick = 0, sdrTimer = 0, sdrClave = "", sdrActual = null;
const sdrControles = {bloque:1024, bufer:32768, buferMan:262144, mensaje:2000, cfo:40000, ruido:30, bo:0, span:6, escala:1.25, txdb:-10, perdida:65.17, portadora:200, fase:25, bitManchester:1, cfoMan:20000, ebn0Man:20, buferTrama:524288};
let sdrCapturaCache;
const realComplejo = (a, b) => a[0]*b[0]+a[1]*b[1];
const imagComplejo = (a, b) => a[0]*b[1]-a[1]*b[0];
const sdrRotar = ([i,q],a) => [i*Math.cos(a)-q*Math.sin(a),i*Math.sin(a)+q*Math.cos(a)];
const sdrAngulo = ([i,q])=>Math.atan2(q,i);
const sdrDato = (k,chi) => {
  const v=Math.sin(k*217.93+chi*17.32)*73548.258;
  return (v-Math.floor(v))*2-1;
};
const sdrSelect = (k,titulo,items) => `<label>${titulo} <select data-sdr-exp="${k}">${items.map(([v,et])=>
  `<option value="${v}" ${sdrControles[k]===v?"selected":""}>${et}</option>`).join("")}</select></label>`;
const sdrNota = txt=>`<p class="muted">${txt}</p>`;
// Fotos de la pantalla del Anritsu MS2038C (14/12/2026), enderezadas y recortadas en presentacion/analizador/.
const sdrFotoAnalizador = (archivo,pie) => `<figure class="sdr-captura"><img src="analizador/${archivo}.jpg" alt="Captura del analizador de espectro: ${pie.replace(/<[^>]+>/g,"")}" loading="lazy"><figcaption>${pie}</figcaption></figure>`;
// Con pulsable, cada tarjeta lleva el cursor a su paso (el índice de la tarjeta es el paso).
const enumSDR = (filas, paso, pulsable=false) => `<div class="fields sdr-composicion">${filas.map(([et,dato],i)=>
  `<div class="${i===paso?'active':''}"${pulsable?` data-sdr-paso="${i}" data-sdr-clave="e${i}" role="button" tabindex="0" aria-label="Ir al paso ${i+1}: ${et}"`:""}><strong>${et}</strong><span>${dato}</span></div>`).join("")}</div>`;
const tiraCamposSDR = (filas,activo) => `<div class="sdr-tira">${filas.map(([nombre,tamano],i)=>
  `<span class="${i===activo?"active":""}" style="--peso:${tamano}">${nombre}</span>`).join("")}</div>`;

// ---- Paquete de la capa de enlace (src/cda/sdr/enlace.py, CapaEnlace.paquetizar):
//   | seq (16) | total (16) | n_bits (16) | datos (bloque − 64) | CRC-16 (16) |
// CRC-16/CCITT-FALSE sobre cabecera, datos y relleno; después se blanquea todo con CCSDS-255.
// Los bits del mensaje son ilustrativos; cabecera, relleno, CRC y blanqueo siguen el código.
const sdrMiles = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g," ");
const sdrUint = (v,n) => Array.from({length:n},(_,i)=>(v>>(n-1-i))&1);
const sdrHex16 = b => parseInt(b.join(""),2).toString(16).toUpperCase().padStart(4,"0");
const sdrGrupos = b => b.join("").match(/.{1,4}/g).join(" ");
function sdrCRCBits(bits){
  let c=0xffff;
  for(const b of bits){const fb=((c>>15)&1)^b;c=(c<<1)&0xffff;if(fb)c^=0x1021;}
  return c;
}
let sdrPN255;
function sdrPN(n){
  // aleatorizador.py: s[k+8] = s[k]⊕s[k+1]⊕s[k+2]⊕s[k+3]⊕s[k+4]⊕s[k+6], estado inicial en unos, período 255.
  if(!sdrPN255){sdrPN255=Array(255).fill(1);for(let k=8;k<255;k++)sdrPN255[k]=[0,1,2,3,4,6].reduce((x,t)=>x^sdrPN255[k-8+t],0);}
  return Array.from({length:n},(_,k)=>sdrPN255[k%255]);
}
function sdrPaqueteReal(){
  const B=sdrControles.bloque, M=sdrControles.mensaje, U=B-64, N=Math.ceil(M/U), seq=N-1, L=M-seq*U;
  const datos=Array.from({length:L},(_,i)=>sdrDato(seq*U+i,7)>0?1:0);
  const cuerpo=[...sdrUint(seq,16),...sdrUint(N,16),...sdrUint(L,16),...datos,...Array(U-L).fill(0)];
  const crc=sdrCRCBits(cuerpo), plano=[...cuerpo,...sdrUint(crc,16)], pn=sdrPN(B);
  return {B,M,U,N,seq,L,crc,cuerpo,plano,blanco:plano.map((b,i)=>b^pn[i])};
}
// Campo a campo, como una trama Ethernet: posición arriba, nombre y valor en la caja, tamaño abajo.
function sdrDiagramaPaquete(P,{ver=[],activo="",llaveCRC=false,llaveBlanqueo=false,bits=P.plano,blanqueado=false,alterado=-1,pasos={}}){
  const r=P.U-P.L;
  const campos=[["seq","seq",0,16],["total","total",16,16],["nbits","n_bits",32,16],["datos","datos",48,P.L],
    ...(r?[["relleno","relleno",48+P.L,r]]:[]),["crc","CRC",P.B-16,16]];
  const anchoCarga=3.6, peso=n=>Math.max(1.35,anchoCarga*n/P.U);
  const columnas=campos.map(([,,,n],i)=>n===16&&i!==3?"1fr":peso(n).toFixed(2)+"fr").join(" ");
  const valor=(clave,a,n)=>{
    if(!ver.includes(clave))return "&nbsp;";
    if(n===16)return sdrHex16(bits.slice(a,a+16));
    if(blanqueado)return "⊕ PN";
    return clave==="relleno"?"ceros":"mensaje";
  };
  return sdrFilaCampos(campos.map(([clave,nombre,a,n])=>[clave,nombre,a,n,valor(clave,a,n),
      [ver.includes(clave)?"":"pend",clave===activo?"activo":"",alterado>=a&&alterado<a+n?"alterado":""].join(" ")]),
    {columnas,pasos,llaves:[...(llaveCRC?[[1,`span ${campos.length-1}`,`CRC-16 sobre ${sdrMiles(P.B-16)} bits`,"crc"]]:[]),
      ...(llaveBlanqueo?[[1,-1,`Blanqueo CCSDS-255 sobre los ${sdrMiles(P.B)} bits`,"blanqueo"]]:[])]});
}
// Fila de campos genérica: [clave, nombre, inicio, largo, valor, clases]; llaves: [desde, hasta, texto, clase].
// pasos: {clave o clase de llave: paso}. Un campo con paso se puede pulsar para llevar el cursor a ese paso.
function sdrFilaCampos(campos,{columnas,unidad="b",llaves=[],pasos={}}){
  const ir=(clave,etiqueta)=>clave in pasos?` data-sdr-paso="${pasos[clave]}" data-sdr-clave="${clave}" role="button" tabindex="0" aria-label="Ir al paso ${pasos[clave]+1}: ${etiqueta}"`:"";
  return `<div class="sdr-paquete" style="grid-template-columns:${columnas}">${campos.map(([clave,nombre,a,n,valor,clases=""])=>
    `<div class="sdr-campo ${clave} ${clases}"${ir(clave,nombre)}>${a==null?"":`<i>${sdrMiles(a)}</i>`}<b>${nombre}</b><code>${valor}</code><small>${typeof n==="number"?sdrMiles(n)+" "+unidad:n}</small></div>`).join("")}${
    llaves.map(([desde,hasta,texto,clase])=>`<div class="sdr-llave ${clase}" style="grid-column:${desde} / ${hasta}"${ir("llave-"+clase,texto)}>${texto}</div>`).join("")}</div>`;
}
function sdrPasoPaquete(que,porque,fuente=""){
  return tarjeta(`<p class="sdr-que">${que}</p><p class="sdr-porque"><strong>Por qué:</strong> ${porque}</p>`+
    (fuente?`<p class="sdr-fuente"><strong>Fuente:</strong> ${fuente}</p>`:""));
}
function sdrArmarPaquete(paso,fuente){
  const P=sdrPaqueteReal(), r=P.U-P.L;
  const orden=[["datos"],["seq","total","nbits"],["relleno"],["crc"],[]];
  const ver=orden.slice(0,paso+1).flat().filter(c=>c!=="relleno"||r);
  const reparto=Array.from({length:P.N},(_,i)=>["Paquete "+i,Math.min(P.U,P.M-i*P.U)]);
  const textos=[
    [`Cortamos el mensaje de ${sdrMiles(P.M)} bits en tramos de ${sdrMiles(P.U)}: salen ${P.N} paquetes. El último lleva ${sdrMiles(P.L)} bits.`,
      `de los ${sdrMiles(P.B)} bits del bloque, 64 quedan para la cabecera y el CRC; el resto es carga útil.`],
    [`Escribimos la cabecera: seq = ${P.seq}, total = ${P.N} y n_bits = ${sdrMiles(P.L)}, tres campos de 16 bits.`,
      `el búfer cíclico entrega las tramas repetidas y en cualquier orden. Con seq y total el receptor las ordena y sabe cuándo completó el mensaje.`],
    [r?`El tramo final no llena los ${sdrMiles(P.U)} bits: se completan con ${sdrMiles(r)} ceros. n_bits indica cuántos bits conservar.`:`Este tramo llena los ${sdrMiles(P.U)} bits: no hace falta relleno.`,
      `todas las tramas miden lo mismo y el receptor las lee siempre con la misma plantilla.`],
    [`Calculamos el CRC-16/CCITT-FALSE sobre cabecera, datos y relleno: ${sdrHex16(sdrUint(P.crc,16))}. Se agrega al final.`,
      `si la copia llega con errores, el receptor la descarta y espera la próxima repetición del lote.`],
    [`Hacemos XOR de los ${sdrMiles(P.B)} bits, CRC incluido, con la secuencia CCSDS-255 del Lab 1, reiniciada en cada trama. Es una segunda capa: los datos ya venían aleatorizados desde la fuente, una vez por archivo.`,
      `rompe las rachas de ceros de la cabecera y del relleno, que el aleatorizador de fuente no toca. El receptor lo deshace antes de verificar el CRC. No se cancelan: las dos usan CCSDS-255 pero en fases distintas. En QPSK, en el paquete k la de fuente va corrida k·960 bits y la del enlace arranca 48 bits antes de los datos; cancelarse exigiría 195·k ≡ 48 (mód 255), que no tiene solución porque 48 no es múltiplo de 15. El texto entra en un solo paquete Manchester, con 48 bits de diferencia. Aunque coincidieran, no habría errores: esos datos solo viajarían sin aleatorizar.`]
  ][paso];
  const antesDespues=paso===4?tarjeta(`<div class="sdr-bits"><span>seq · total</span><code>${sdrGrupos(P.plano.slice(0,32))}</code><span>blanqueado</span><code>${sdrGrupos(P.blanco.slice(0,32))}</code></div>`):"";
  return (paso===0?tiraCamposSDR(reparto,P.N-1):"")+
    sdrDiagramaPaquete(P,{pasos:{datos:0,seq:1,total:1,nbits:1,relleno:2,crc:3,"llave-crc":3,"llave-blanqueo":4},
      ver:paso===4?["seq","total","nbits","datos","relleno","crc"]:ver,activo:orden[paso][0]||"",
      llaveCRC:paso>=3,llaveBlanqueo:paso===4,bits:paso===4?P.blanco:P.plano,blanqueado:paso===4})+
    sdrPasoPaquete(...textos,...(fuente?[fuente]:[]))+antesDespues+
    sdrNota(`Paquete ${P.seq} de ${P.N} · valores en hexadecimal. Los bits del mensaje son ilustrativos; cabecera, CRC y blanqueo se calculan como en <code>src/cda/sdr/enlace.py</code>.${paso===4?" Sigue: el paquete entra en la trama de radio.":""}`);
}
function sdrLeerPaquete(paso,fuente){
  const P=sdrPaqueteReal(), r=P.U-P.L, todos=["seq","total","nbits","datos","relleno","crc"];
  const textos=[
    [`Llegan ${sdrMiles(P.B)} bits blanqueados: la cabecera todavía no se puede leer.`,`el blanqueo cubre todo el paquete, CRC incluido.`],
    [`Hacemos XOR con la misma secuencia CCSDS-255, reiniciada en la trama. Reaparecen los valores originales.`,`XOR con la misma secuencia deshace el blanqueo.`],
    [`Recalculamos el CRC sobre los primeros ${sdrMiles(P.B-16)} bits y coincide con el recibido: ${sdrHex16(sdrUint(P.crc,16))}.`,`solo una copia que pasa el CRC puede escribir en el mensaje.`],
    [`Leemos la cabecera: paquete ${P.seq} de ${P.N}, con ${sdrMiles(P.L)} bits válidos.`,`seq ubica el tramo en el mensaje y total dice cuántos faltan.`],
    [r?`Conservamos ${sdrMiles(P.L)} bits de datos y descartamos los ${sdrMiles(r)} de relleno.`:`Conservamos los ${sdrMiles(P.L)} bits de datos: este paquete no tiene relleno.`,`n_bits separa el final del mensaje del relleno.`]
  ][paso];
  return sdrDiagramaPaquete(P,{pasos:{"llave-blanqueo":1,crc:2,"llave-crc":2,seq:3,total:3,nbits:3,datos:4,relleno:4},
      ver:todos,activo:["","","crc","seq","datos"][paso],llaveCRC:paso===2,llaveBlanqueo:paso<2,
      bits:paso===0?P.blanco:P.plano,blanqueado:paso===0})+sdrPasoPaquete(...textos,...(fuente?[fuente]:[]))+
    sdrNota(`Paquete ${P.seq} de ${P.N} · valores en hexadecimal.`);
}
function sdrPorQueCampos(){
  const U=sdrControles.bloque-64;
  return tabla(["Campo","Bits","Por qué ese tamaño"],[
    ["seq","16","El audio ocupa 40 014 paquetes. Con 15 bits se cuentan 32 768; con 16, hasta 65 535."],
    ["total","16","Mismo rango que seq. El receptor sabe cuántos paquetes esperar y cuándo terminó."],
    ["n_bits","16",`Alcanzarían ${Math.ceil(Math.log2(U+1))} bits para contar hasta ${sdrMiles(U)}. Con 16, la cabecera queda en tres campos iguales y 48 bits fijos.`],
    ["datos",sdrMiles(U),`Lo que queda del bloque de ${sdrMiles(sdrControles.bloque)} bits después de los 64 de control.`],
    ["CRC","16","CRC-16/CCITT-FALSE, polinomio 0x1021. Detecta toda ráfaga de hasta 16 bits; una copia dañada al azar pasa con probabilidad cercana a 1 en 65 536."]
  ])+sdrNota("El control suma siempre 64 bits: pesa menos cuanto más grande es el bloque. Eso abre el compromiso del tamaño del paquete.");
}
function sdrTamanoPaquete(){
  if(isMan())return tabla(["Bloque","Búfer RX","Tasa útil"],[["768 bits","2¹⁸","3,3 kbit/s"],["1024 bits","2¹⁸","3,6 kbit/s"],["2048 bits","2¹⁸","1,5 kbit/s"],["<strong>2048 bits</strong>","<strong>2¹⁹</strong>","<strong>5,2 kbit/s</strong>"]])+
    sdrNota("Ida: una trama de 2048 bits ocupa 170 880 muestras. Con 2¹⁸ no siempre entra entera en la lectura; con 2¹⁹ sí, y rinde 46 % más que 1024 bits.");
  const fila=(et,v)=>[et,...v];
  return `<div class="sdr-compromiso">`+tabla(["","768","1024","2048"],[
    fila("Bits útiles",["704","960","1 984"]),
    fila("Control / bloque",["8,3 %","6,3 %","3,1 %"]),
    fila("Paquetes · 40 000 bits",["57","42","21"]),
    fila("Lecturas por envío",["18–19","11–12","14–24"]),
    fila("Tasa útil · búfer 32 768*",["58,84","87,13","83,40"]),
    fila("Tasa útil · búfer 16 384*",["51,95","66,57","46,63"]),
    fila("Errores a −40 dB",["0","0","2 / 102 400"])
  ])+`</div>`+
  tarjeta(`<p class="sdr-que"><strong>Paquete más grande:</strong> menos bits de control por bit útil, menos paquetes y menos lotes que cargar.</p>
    <p class="sdr-que"><strong>Paquete más chico:</strong> la trama es corta, entran más tramas completas en cada lectura y un error descarta menos bits.</p>
    <p class="sdr-porque"><strong>Elegimos 1024 bits:</strong> pasar de 768 a 1024 bajó las lecturas de 18–19 a 11–12. Con 2048 la trama larga se corta más seguido en el borde de la lectura: las lecturas suben y la mediana baja.</p>`)+
  sdrNota("* Mediana en kbit/s en el banco físico, con −10 dB de ganancia TX. Errores: ensayo de carga conocida a −40 dB, búfer de 32 768.");
}
// ---- Trama de radio del retorno (src/cda/sdr/parametros.py, ParametrosQPSK):
//   | STF 16 × 2 símbolos | LTF 2 × 32 símbolos | paquete (bloque / 2 símbolos QPSK) | guarda 64 períodos |
// 8 muestras por símbolo y 48 de cola del RRC (span 6): con 1024 bits, 5424 muestras.
const SDR_TRAMA = {stf:32, ltf:64, guarda:64, sps:8, cola:48};
const sdrMuestrasTrama = b => (SDR_TRAMA.stf+SDR_TRAMA.ltf+b/2+SDR_TRAMA.guarda)*SDR_TRAMA.sps+SDR_TRAMA.cola;
// Ida: idle 64 + ASM 24 + bloque, 80 muestras por bit.
const sdrMuestrasTramaMan = b => (88+b)*80;
function sdrDiagramaTrama(B,{ver=[],activo="",llavePreambulo=false,llaveTotal=false,bitsCarga=false,pasos={}}){
  const p=B/2, {stf,ltf,guarda}=SDR_TRAMA, muestras=sdrMuestrasTrama(B);
  const campos=[["stf","STF",0,stf,"16 × 2"],["ltf","LTF",stf,ltf,"2 × 32"],
    ["paq","paquete",stf+ltf,p,bitsCarga?`${sdrMiles(B)} b`:"QPSK"],["guarda","guarda",stf+ltf+p,guarda,"ceros"]];
  return sdrFilaCampos(campos.map(([clave,nombre,a,n,valor])=>[clave,nombre,a,n,ver.includes(clave)?valor:"&nbsp;",
      [ver.includes(clave)?"":"pend",clave===activo?"activo":""].join(" ")]),
    {columnas:"1.1fr 1.5fr 3.4fr 1.25fr",unidad:"sím",pasos,llaves:[
      ...(llavePreambulo?[[1,3,"Preámbulo conocido","preambulo"]]:[]),
      ...(llaveTotal?[[1,-1,`${sdrMiles(stf+ltf+p+guarda)} períodos × 8 + 48 de cola = ${sdrMiles(muestras)} muestras`,"total"]]:[])]});
}
function sdrArmarTrama(paso){
  const B=sdrControles.bloque, p=B/2, {stf,ltf,guarda}=SDR_TRAMA, periodos=stf+ltf+p+guarda, muestras=sdrMuestrasTrama(B);
  const orden=[["paq"],[],["stf"],["ltf"],["guarda"],[]];
  const ver=orden.slice(0,paso+1).flat();
  const textos=[
    [`Partimos del paquete blanqueado de ${sdrMiles(B)} bits que armamos en el bloque anterior.`,
      `la trama de radio no mira el contenido del paquete: lo transporta entero.`],
    [`QPSK Gray: cada símbolo lleva 2 bits, así que los ${sdrMiles(B)} bits ocupan ${sdrMiles(p)} símbolos.`,
      `es la modulación del retorno en el Lab 2: 2,048 Mbit/s con 1,024 Mbaudios.`],
    [`Anteponemos el STF: un patrón de 2 símbolos repetido 16 veces, ${stf} símbolos.`,
      `el receptor compara cada muestra con la que llegó 16 muestras antes. Dentro del STF son iguales salvo por el giro que agrega el CFO: así detecta la trama sin conocer la frecuencia, y del ángulo entre copias saca el CFO grueso.`],
    [`Sigue el LTF: dos mitades iguales de 32 símbolos conocidos, ${ltf} en total.`,
      `el receptor conoce estos 64 símbolos: con ellos fija el inicio exacto, termina de corregir la frecuencia y mide la fase que queda.`],
    [`Cerramos con ${guarda} períodos de ceros.`,
      `el transmisor repite el lote sin pausa: la guarda deja que se apaguen las colas del filtro antes del STF siguiente.`],
    [`Con 8 muestras por símbolo y la cola del RRC, la trama ocupa ${sdrMiles(muestras)} muestras: ${num(1000*muestras/SDR_FS,3)} ms a 8,192 Mmuestras/s.`,
      `${stf+ltf+guarda} de los ${periodos} períodos no llevan paquete (${num(100*(stf+ltf+guarda)/periodos,1)} %). Es el precio de encontrar y sincronizar cada trama por separado.`]
  ][paso];
  return sdrDiagramaTrama(B,{pasos:{paq:0,stf:2,ltf:3,"llave-preambulo":3,guarda:4,"llave-total":5},ver:paso===5?["stf","ltf","paq","guarda"]:ver,activo:orden[paso][0]||(paso===1?"paq":""),
      llavePreambulo:paso>=3,llaveTotal:paso===5,bitsCarga:paso===0})+
    sdrPasoPaquete(...textos)+
    sdrNota("Posiciones y tamaños en períodos de símbolo, como en <code>src/cda/sdr/parametros.py</code>. Sigue: la forma de onda.");
}
function sdrPorQueTrama(){
  return tabla(["Campo","Tamaño","Por qué ese tamaño"],[
    ["STF","32 sím<br>16 × 2","Un patrón de 2 símbolos (16 muestras) repetido 16 veces. El receptor mide el ángulo entre copias separadas 16 muestras. Un ángulo solo se lee entre −180° y +180°, así que el CFO grueso alcanza ±8\u202f192\u202f000 / (2 · 16) = ±256 kHz. Con 16 repeticiones la zona repetida dura más que la ventana de detección de 128 muestras. Barrido S4 (14, 16 y 24 repeticiones): todas dieron 50/50 tramas. Con 24 el error del grueso bajó de −592 a −379 Hz, pero después del fino las tres quedaron entre −2 y −3 Hz. 16 mantiene corto el preámbulo."],
    ["LTF","64 sím<br>2 × 32","Una mitad de 32 símbolos QPSK conocidos, enviada dos veces. El receptor le quita la modulación y mide el giro entre símbolos separados primero 8 y después 32 símbolos. El retardo de 8 cubre ±64 kHz y elige la vuelta correcta; el de 32 da la precisión. Con mitades de 16 el retardo de 32 se quedaba sin datos y el fino daba 0. Barrido S5: con mitades de 64 el desvío bajó de 9,9 a 3,6 Hz, a cambio de 64 símbolos más por trama; quedó 32."],
    ["Paquete",`${sdrMiles(sdrControles.bloque/2)} sím`,`${sdrMiles(sdrControles.bloque)} bits a 2 bits por símbolo QPSK. El tamaño del bloque se discute en Paquetes y en Tamaño de trama.`],
    ["Guarda","64 sím","64 períodos de ceros. Cada pulso del filtro dura unos 6 símbolos, así que el final de una trama sigue sonando un poco. Los ceros dejan que se apague antes del STF siguiente. Por aire, con buena señal, 32, 64 y 128 símbolos dieron 63, 55 y 54 kbit/s: la guarda corta deja más tiempo para datos. Cerca del límite del enlace fue al revés: 130, 90 y 38 errores en 51\u202f200 bits. 64 queda en el medio; esa tendencia falta repetirla."]
  ])+sdrNota("Los rangos de CFO salen de la geometría del preámbulo (<code>src/cda/sdr/parametros.py</code>, <code>src/cda/sdr/receptor.py</code>): son el diseño, no un límite medido. En el banco se probó un corrimiento de ±1 kHz y se estimaron −968 y +991 Hz, con 50/50 tramas. Barridos S3, S4 y S5 por aire.");
}
// Lectura del receptor sobre el búfer cíclico: tramas enteras dentro de W muestras. En promedio, W/T − 1.
function sdrTramasLectura(paso){
  const man=isMan(), B=sdrControles.bloque, W=man?sdrControles.buferMan:sdrControles.bufer;
  const T=man?sdrMuestrasTramaMan(B):sdrMuestrasTrama(B), o=(paso/8)*T;
  const tramas=[];
  for(let a=-o;a<W;a+=T)tramas.push([a,a+T]);
  const enteras=tramas.filter(([a,b])=>a>=0&&b<=W).length;
  const barra=tramas.map(([a,b])=>{
    const ini=Math.max(0,a), fin=Math.min(W,b), entera=a>=0&&b<=W;
    return `<span class="${entera?"entera":"cortada"}" style="left:${100*ini/W}%;width:${100*(fin-ini)/W}%">${entera&&(fin-ini)/W>.08?"trama":""}</span>`;
  }).join("");
  const filas=(man?[2048]:[768,1024,2048]).map(b=>{
    const t=man?sdrMuestrasTramaMan(b):sdrMuestrasTrama(b), prom=Math.max(0,W/t-1);
    return [`${sdrMiles(b)} bits`,sdrMiles(t),num(prom,2),sdrMiles(Math.round(prom*(b-64)))];
  });
  return `<div class="sdr-lectura" aria-label="Lectura de ${W} muestras">${barra}</div>
    <div class="sdr-lectura-eje"><span>0</span><span>lectura de ${sdrMiles(W)} muestras</span><span>${sdrMiles(W)}</span></div>`+
    campos([["Muestras por trama",sdrMiles(T)],["Tramas enteras en esta lectura",String(enteras)],["Promedio",num(Math.max(0,W/T-1),2)]])+
    tabla(["Bloque","Muestras por trama","Tramas enteras por lectura","Bits útiles por lectura"],filas)+
    sdrPasoPaquete(
      man?`Con 2¹⁸ muestras entran en promedio ${num(262144/T-1,2)} tramas enteras por lectura (medido: 27/50 detecciones); con 2¹⁹, ${num(524288/T-1,2)}.`
        :`Una trama más larga lleva más bits, pero entran menos enteras en cada lectura y la que cae en el borde se pierde entera.`,
      man?`la trama Manchester ocupa 170 880 muestras: por eso la ida usa un búfer de 2¹⁹.`
        :`con 16 384 muestras, 2048 bits da ${num(16384/sdrMuestrasTrama(2048)-1,2)} tramas enteras por lectura; el banco midió 0,70. Con 32 768, 1024 y 2048 bits entregan casi los mismos bits por lectura, y 1024 pierde menos cuando una trama se corta.`)+
    sdrNota("Promedio sobre la posición en que empieza la lectura: W/T − 1, con W muestras por lectura y T por trama. La barra corre esa posición."+
      (man?"":" En el emulador calibrado (barrido S2, TX −10 dB, <code>presentacion/registros/s2_emulador.json</code>), mandar el archivo con 1024 bits llevó una mediana de 43 lecturas con 16\u202f384 muestras y 16 con 32\u202f768."));
}
function sdrBarridoGuarda(){
  // Barrido S3: QPSK, bloque de 1024 bits (512 símbolos), búfer de 2¹⁴ muestras.
  // Tasa útil en el punto de trabajo (−10 dB) y errores en el borde (−40 dB): barrido S3.
  const otros=SDR_TRAMA.stf+SDR_TRAMA.ltf+512;
  return tabla(["Guarda","Guarda en la trama","Tasa útil · −10 dB","Errores · −40 dB"],[[32,"63",130],[64,"55",90],[128,"54",38]].map(([g,t,e])=>
    [g===64?`<strong>${g} sím</strong>`:`${g} sím`,num(100*g/(otros+g),1)+" %",t+" kbit/s",`${e} / 51\u202f200`]))+
    sdrPasoPaquete("Con buena señal, la guarda corta rinde más: hay más tiempo para datos. Cerca del límite del enlace pasa lo contrario: con más guarda hubo menos errores.",
      "64 es un compromiso entre las dos cosas. El orden de los errores salió de una sola pasada: hay que repetirlo, con las guardas intercaladas, antes de atribuírselo a la guarda.")+
    sdrNota("Barrido S3 por aire: QPSK, bloque de 1024 bits, búfer de 2¹⁴ muestras. Tasa útil: mediana de tres envíos..");
}
function sdrConstruirTrama(paso){
  const man=isMan(), bloque=sdrControles.bloque;
  const piezas=man?[["Carga",bloque+" bits",bloque],["Idle","64 bits conocidos",64],["ASM","24 bits",24]]:
    [["Carga",bloque+" bits → "+(bloque/2)+" símbolos",bloque/2],["STF","2 símbolos × 16",32],["LTF","32 símbolos × 2",64],["Guarda","64 períodos",64]];
  const orden=[1,2,0,3].filter(i=>i<=paso&&i<piezas.length);
  const camposActuales=orden.map(i=>piezas[i]);
  const periodos=camposActuales.reduce((n,[,,largo])=>n+largo,0);
  const duracion=periodos/(man?32:1024);
  return campos([["Trama",man?"Manchester · ida":"QPSK · retorno"],["Campos cargados",periodos+(man?" bits":" períodos")],["Duración nominal",num(duracion,3)+" ms"]])+
    tiraCamposSDR(camposActuales.map(([nombre,,largo])=>[nombre,largo]),orden.indexOf(paso))+
    enumSDR(camposActuales,orden.indexOf(paso))+
    sdrNota(paso===0?"Partimos del paquete con cabecera y datos.":man?
        ["","Se antepone una secuencia conocida para adquisición.","El marcador completa la referencia y señala el inicio del bloque.","Cada bit se convierte en dos mitades de signo opuesto. Las 40 muestras por mitad dan 80 por bit."][paso]:
        ["","La repetición crea una meseta de autocorrelación.","La plantilla conocida fija tiempo y fase.","Se añade la guarda para separar las tramas."][paso]);
}
function sdrCaptura(){
  const {cfo,ruido}=sdrControles,key=cfo+"/"+ruido;
  if(sdrCapturaCache?.key===key)return sdrCapturaCache;
  // Trama como la de src/cda/sdr/trama.py: símbolos QPSK sobre la grilla de 8 muestras, conformados con el RRC.
  // STF: 2 símbolos repetidos 16 veces · LTF: 32 símbolos repetidos 2 veces · datos. Antes, silencio (la guarda de la trama anterior).
  const n=1200, sps=8, k2=Math.SQRT1_2;
  const qpsk=(k,c)=>[sdrDato(k,c)<0?-k2:k2,sdrDato(k,c+1)<0?-k2:k2];
  const stf=[qpsk(1,11),qpsk(2,11)], ltf=Array.from({length:32},(_,k)=>qpsk(k,13));
  const simbolos=[];   // [muestra, símbolo]
  for(let k=0;k<32;k++)simbolos.push([SDR_STF_INICIO+k*sps,stf[k%2]]);
  for(let k=0;k<64;k++)simbolos.push([SDR_LTF_INICIO+k*sps,ltf[k%32]]);
  for(let t=SDR_LTF_INICIO+512;t<n-30;t+=sps)simbolos.push([t,qpsk(t,15)]);
  const up=Array.from({length:n},()=>[0,0]);
  simbolos.forEach(([t,v])=>{up[t]=v;});
  const conformada=sdrFiltrarRRC(up), escala=.9/Math.max(...conformada.flatMap(p=>[Math.abs(p[0]),Math.abs(p[1])]));
  const base=conformada.map(([a,b])=>[a*escala,b*escala]);
  const plantilla=base.slice(SDR_LTF_INICIO,SDR_LTF_INICIO+256);   // media LTF tal como sale del TX
  const r=base.map((p,i)=>{
    const [a,b]=sdrRotar(p,2*Math.PI*cfo*i/SDR_FS+.2);
    return [a+ruido/100*sdrDato(i,1),b+ruido/100*sdrDato(i,2)];
  });
  const rf=sdrFiltrarRRC(r), medidaCruda=sdrMetrica(r), medida=sdrMetrica(rf);
  const suma=[0,0];
  let tramo;
  for(let d=0;d<medida.length;){
    if(medida[d].m<=SDR_UMBRAL){d++;continue;}
    let end=d;
    while(end<medida.length&&medida[end].m>SDR_UMBRAL)end++;
    if(end-d>=SDR_MIN_TRAMO){
      tramo=[d,end];
      for(let k=d;k<end;k++){suma[0]+=medida[k].p[0];suma[1]+=medida[k].p[1];}
      break;
    }
    d=end;
  }
  const pico=tramo?medida.slice(tramo[0],tramo[1]).reduce((m,x,i)=>x.m>medida[m].m?tramo[0]+i:m,tramo[0]):null;
  const estimado=sdrAngulo(suma)*SDR_FS/(2*Math.PI*SDR_D);
  // Rama de datos, en paralelo a la de detección: la captura sin el primer RRC, con el CFO grueso corregido (rx),
  // y su paso por el filtro acoplado (ra), como Receptor._demodular (pasos 3 y 5).
  const rx=r.map((p,i)=>sdrRotar(p,-2*Math.PI*estimado*i/SDR_FS)), ra=sdrFiltrarRRC(rx);
  return sdrCapturaCache={key,r,rf,rx,ra,medida,medidaCruda,suma,estimado,plantilla,tramo,pico,simbolos,ltf,escala};
}
// RRC del retorno (β = 0,35, 8 muestras por símbolo, span 6), como src/cda/modulacion/pulsos.py; energía unitaria.
const SDR_RRC=(()=>{const b=.35,sps=8,L=6*sps,h=[];
  for(let k=-L/2;k<=L/2;k++){const t=k/sps;let v;
    if(t===0)v=1-b+4*b/Math.PI;
    else if(Math.abs(Math.abs(4*b*t)-1)<1e-9)v=b/Math.SQRT2*((1+2/Math.PI)*Math.sin(Math.PI/(4*b))+(1-2/Math.PI)*Math.cos(Math.PI/(4*b)));
    else v=(Math.sin(Math.PI*t*(1-b))+4*b*t*Math.cos(Math.PI*t*(1+b)))/(Math.PI*t*(1-(4*b*t)**2));
    h.push(v);}
  const e=Math.sqrt(h.reduce((s,v)=>s+v*v,0));return h.map(v=>v/e);})();
function sdrFiltrarRRC(r){
  const L=SDR_RRC.length,m=(L-1)/2;
  return r.map((_,i)=>{let a=0,b=0;for(let k=0;k<L;k++){const j=i+k-m;if(j<0||j>=r.length)continue;a+=SDR_RRC[k]*r[j][0];b+=SDR_RRC[k]*r[j][1];}return [a,b];});
}
function sdrMetrica(r){
  // M(d) = |P(d)|² / (R₁(d)·R(d)), anulada donde no hay energía (src/cda/sdr/deteccion.py, metrica_schmidl_cox).
  const n=r.length, potencia=r.reduce((s,p)=>s+realComplejo(p,p),0)/n;
  return Array.from({length:n-SDR_W-SDR_D+1},(_,d)=>{
    let re=0,im=0,e1=0,e2=0;
    for(let m=0;m<SDR_W;m++){
      const a=r[d+m],b=r[d+m+SDR_D];
      re+=realComplejo(a,b);im+=imagComplejo(a,b);
      e1+=realComplejo(a,a);e2+=realComplejo(b,b);
    }
    return {p:[re,im],m:e2<.25*SDR_W*potencia?0:(re*re+im*im)/(e1*e2+1e-12)};
  });
}
const sdrFase = p=>num(sdrAngulo(p)*180/Math.PI,2)+"°";
const sdrComplejo = ([i,q])=>`${num(i,3)} ${q<0?"−":"+"} j${num(Math.abs(q),3)}`;
const sdrGrados=a=>{const g=Math.round(a*180/Math.PI);return (g<0?"−":"")+Math.abs(g)+"°";};
const SDR_CUADROS_SYNC=[60,110,90,50,77,60,70];
const sdrHz=v=>(v<0?"−":"")+sdrMiles(Math.round(Math.abs(v)))+" Hz";
function sdrSincronizacion(paso,f=0){
  // Receptor.detectar y pasos 2 a 7 de Receptor._demodular (src/cda/sdr/receptor.py) sobre una captura sintética con los parámetros del retorno.
  // Dos ramas en paralelo desde la misma captura r: detección (RRC → M(d) → meseta → CFO grueso) y datos (r sin ese filtro:
  // corregir CFO → LTF → filtro acoplado → alinear). La rama de detección solo entrega dónde está la trama y el CFO grueso.
  const {r,rf,rx,ra,medida,medidaCruda,suma,estimado,plantilla,tramo,pico,simbolos,escala,ltf}=sdrCaptura();
  const largo=tramo?tramo[1]-tramo[0]:0, cfo=sdrControles.cfo;
  const correl=d=>{let a=0,b=0;plantilla.forEach((t,i)=>{a+=realComplejo(t,rx[d+i]);b+=imagComplejo(t,rx[d+i]);});return Math.hypot(a,b);};
  const posiciones=Array.from({length:77},(_,i)=>{const j=SDR_LTF_INICIO-38+i;return [j,correl(j)+correl(j+256)];});
  const inicio=posiciones.reduce((a,b)=>a[1]>b[1]?a:b)[0];
  const fin=SDR_CUADROS_SYNC[paso]-1, u=f/fin;   // avance del cuadro dentro del paso, de 0 a 1
  const d=Math.round(u*450), hasta=Math.round(u*479);
  // Paso 7: CFO fino en cascada (retardos 8 y 32) y fase/ganancia h con el LTF, como cfo_fino_cascada y el paso 7 de _demodular,
  // sobre la salida del filtro acoplado de la rama de datos.
  const refs=Array.from({length:64},(_,k)=>ltf[k%32]);
  const z=refs.map((_,k)=>ra[inicio+k*8].map(v=>v/escala));
  const uk=z.map((p,k)=>[realComplejo(refs[k],p),imagComplejo(refs[k],p)]);   // z·conj(ref): queda solo el giro
  let fino=0;
  for(const [n,l] of [[0,8],[1,32]]){
    const acc=[0,0];for(let k=0;k+l<64;k++){acc[0]+=realComplejo(uk[k],uk[k+l]);acc[1]+=imagComplejo(uk[k],uk[k+l]);}
    let fl=sdrAngulo(acc)*SDR_FS/(2*Math.PI*l*8);
    if(n){const paso_=SDR_FS/(l*8);fl+=paso_*Math.round((fino-fl)/paso_);}
    fino=fl;
  }
  const zc=z.map((p,k)=>sdrRotar(p,-2*Math.PI*fino*k*8/SDR_FS));
  const h=[0,0];zc.forEach((p,k)=>{h[0]+=realComplejo(refs[k],p);h[1]+=imagComplejo(refs[k],p);});h[0]/=64;h[1]/=64;
  const faseH=sdrAngulo(h), modH=Math.hypot(...h);
  // Lleva una muestra filtrada (instante t) al plano de los símbolos, con la fracción g de la corrección fina aplicada.
  const procesar=(t,g=1)=>{const p=sdrRotar(ra[t].map(v=>v/escala),-g*(2*Math.PI*fino*(t-inicio)/SDR_FS+faseH));const a=1+g*(1/modH-1);return [p[0]*a,p[1]*a];};
  const etapas=[["s-filtro","Filtrar","con el RRC","banda","rama-det"],["s-metrica","Buscar STF",`M = ${num(medida[paso===1?d:tramo?pico:0].m,2)}`,"parecido","rama-det"],
    ["s-meseta","¿Hay trama?",tramo?`${largo}`:"no hay","seguidas > 0,5","rama-det"],["s-cfo","Corregir",`${num(estimado/1000,1)} kHz`,"frecuencia","rama-dat"],
    ["s-ltf","Ubicar LTF",`n = ${inicio}`,"inicio","rama-dat"],["s-acoplado","Filtro acoplado","RRC · cada 8","a símbolos","rama-dat"],
    ["s-fase","Alinear",`${sdrGrados(faseH)}`,"CFO fino y fase","rama-dat"]];
  const ramas=[[1,5,"Rama de detección: captura → RRC → STF. Solo entrega dónde está la trama y el CFO grueso.","det"],
    [1,5,"Rama de datos, en paralelo: la misma captura, sin ese RRC → CFO, LTF, filtro acoplado, alineación.","dat"]];
  const textos=[
    ["La captura se abre en dos ramas en paralelo. Esta es la de detección: pasa todo el búfer por el mismo RRC del transmisor, sin saber todavía dónde empieza la trama ni cuánto se corrió la frecuencia. Su salida solo se usa para buscar el STF; los datos siguen por la otra rama, sin este filtro.",
      "la métrica del paso siguiente está normalizada por la energía recibida. A banda completa, el ruido de los 8,192 MHz infla esa energía y la métrica no llega al umbral. El RRC deja solo la banda de la señal, 1,38 MHz, unos 7,7 dB menos de ruido, y como es lineal e invariante no rompe la repetición del STF. Sin el filtro, con Eᵦ/N₀ = 10 dB se perdía entre el 20 y el 40 % de las tramas.",
      "<code>src/cda/sdr/receptor.py</code>, <code>Receptor.detectar</code> (<code>filtrar_deteccion</code>); RRC de <code>src/cda/modulacion/pulsos.py</code> (β = 0,35, 8 muestras por símbolo, span 6)."],
    [`Desliza dos ventanas de 128 muestras, A y B, con B 16 muestras más adelante, y en cada posición d mide cuánto se parecen: M(d), entre 0 y 1. Ahora d = ${d} y M = ${num(medida[d].m,2)}.`,
      "el STF repite un patrón de 2 símbolos, 16 muestras, 16 veces. Sobre el STF las dos ventanas son copias y M se acerca a 1; sobre ruido o datos queda baja. M no depende del nivel de la señal, así que el umbral sirve con cualquier ganancia.",
      "<code>src/cda/sdr/deteccion.py</code>, <code>metrica_schmidl_cox</code>; <code>w_det = 128</code>, <code>stf_periodo_sym = 2</code> y <code>stf_reps = 16</code> en <code>src/cda/sdr/parametros.py</code>."],
    [tramo?`M supera 0,5 durante ${largo} posiciones seguidas. La trama empieza donde M es máxima, en la muestra ${pico}.`:"M no llega a superar 0,5 durante 48 posiciones seguidas: no se detecta trama.",
      "un pico corto puede ser ruido o un flanco; el STF da una meseta larga. Con las dos ventanas enteras dentro del STF, M ≈ 1 durante 256 − 128 − 16 = 112 posiciones, y en los bordes sigue sobre 0,5 mientras las ventanas cubren buena parte del STF. Pedir 48 seguidas descarta los picos sueltos: con el TX apagado, el banco dio 0 falsas alarmas.",
      "<code>src/cda/sdr/deteccion.py</code>, <code>plateaus</code>; <code>umbral = 0.5</code> y <code>min_run = 48</code> en <code>src/cda/sdr/parametros.py</code>; captura de falsas detecciones del banco."],
    [`El ángulo de la suma de los productos sobre toda la meseta da el corrimiento: ${sdrHz(estimado)} estimados para ${sdrHz(cfo)} inyectados. Ese valor pasa a la rama de datos, que gira la captura sin filtrar en sentido contrario; quedan ${num(Math.abs(estimado-cfo)/1000,1)} kHz, que saca el CFO fino en Alinear.`,
      `entre dos copias separadas 16 muestras, un corrimiento f gira la fase 2π·f·16/fs. El rango es ±fs/(2·16) = ±256 kHz. Sumar toda la meseta baja la varianza: con un solo producto, a Eᵦ/N₀ baja quedaban residuos de unos 3 kHz. En el banco el TX y el RX comparten cristal: con TX −10 dB el receptor midió una mediana de −1,8 Hz.`,
      "<code>src/cda/sdr/deteccion.py</code>, <code>cfo_grueso</code>; banco: barrido S1 (<code>presentacion/sdr-datos.js</code>), TX −10 dB (desvío 9,7 Hz)."],
    [`Con la frecuencia corregida, correlaciona con media plantilla del LTF y suma las dos mitades. El máximo marca el comienzo del LTF: muestra ${inicio}.`,
      "el LTF es una secuencia conocida de 32 símbolos repetida dos veces. Sumar las magnitudes de las dos mitades, sin exigir que estén en fase, tolera el doble de CFO residual que correlacionar el LTF entero. Desde acá el receptor sabe dónde cae cada símbolo.",
      "<code>src/cda/sdr/receptor.py</code>, <code>Receptor._demodular</code> (paso 4); <code>ltf_mitad_sym = 32</code> en <code>src/cda/sdr/parametros.py</code>."],
    [`Desde el comienzo del LTF, la rama de datos pasa la captura corregida por el filtro acoplado, el mismo RRC del transmisor, y toma una muestra cada 8 desde n = ${inicio}, descontado el retardo del filtro. Los puntos marcan esas muestras.`,
      "es el filtro acoplado al pulso: maximiza la SNR en el instante de cada símbolo, y los dos RRC juntos forman un coseno alzado, así que en esos instantes los vecinos no interfieren. Es el mismo filtro de la rama de detección, pero no se reutiliza aquella salida: allá se filtró antes de corregir la frecuencia, con la señal corrida respecto de la banda del RRC. El rango de diseño, ±256 kHz, es comparable con la media banda de 0,69 MHz; filtrar después de corregir mantiene el filtro acoplado.",
      "<code>src/cda/sdr/receptor.py</code>, paso 5 de <code>Receptor._demodular</code> (<code>y = convolve(r[ini:…], rrc[::-1].conj())</code>, <code>sym = y[L − 1 :: sps]</code>); Lab 3, <code>filtro_acoplado</code> y <code>seleccionar_observaciones</code>."],
    [`Con el LTF conocido, el receptor mide cuánto giran todavía los símbolos y cuánto están rotados: queda un residuo de ${sdrHz(fino)} y una fase de ${sdrGrados(faseH)}. Corrige los dos y divide por la ganancia del canal: los símbolos caen sobre los cuatro puntos QPSK.`,
      "multiplicar cada símbolo recibido por el conjugado del que se esperaba deja solo el giro. La pendiente de ese giro es el residuo de frecuencia, medido con retardos de 8 y 32 símbolos en cascada: el corto da el rango y el largo la precisión. Su valor medio es la fase. Como la referencia es conocida, la fase queda fijada sin la ambigüedad de 90° de QPSK. Durante los datos, el lazo de Costas sigue la fase que reste (Decisión y métricas).",
      "<code>src/cda/sdr/receptor.py</code>, <code>cfo_fino_cascada</code> y paso 7 de <code>Receptor._demodular</code> (<code>h</code>); <code>retardos_fino = (8, 32)</code>."]
  ][paso];
  let visual;
  // Ejes fijos mientras la curva se traza: una serie invisible sin rótulo marca los extremos.
  const ejes=(x0,x1,y0,y1)=>series("","transparent",[[x0,y0],[x1,y1]]);
  const umbral=series("Umbral 0,5",colors.ref,[[0,.5],[479,.5]],true), curva=(m,et,c,n)=>series(et,c,m.slice(0,n+1).map((p,i)=>[i,p.m]));
  if(paso===0){
    // El filtro avanza sobre el STF y el comienzo del LTF: detrás queda la salida limpia y sus valores en los instantes de símbolo.
    const x0=SDR_STF_INICIO-16, x1=SDR_STF_INICIO+232, corte=Math.round(x0+u*(x1-x0));
    const tramoI=(v,a,b)=>v.slice(a,b+1).map((p,k)=>[a+k,p[0]]);
    const instantes=simbolos.filter(([t])=>t>=x0&&t<=corte);
    const lim=Math.max(...r.slice(x0,x1+1).map(p=>Math.abs(p[0])))*1.05;
    visual=graph("Índice de muestra","Componente I",[series("Recibida, con ruido",colors.hw,tramoI(r,x0,x1)),
      series("Después del RRC",colors.sim,tramoI(rf,x0,corte)),{...series("Instantes de símbolo",colors.ref,instantes.map(([t])=>[t,rf[t][0]])),scatter:true},
      ejes(x0,x1,-lim,lim)]);
    chart.active=corte;

  }else if(paso===1){
    // Las ventanas A y B se deslizan por la captura filtrada y M(d) se traza debajo, punto a punto.
    visual=graph("Índice de muestra","I filtrada",[series("Captura · componente I",colors.sim,rf.slice(0,600).map((a,i)=>[i,a[0]])),
      series("Ventana A","#5ed6f1",[]),series("Ventana B (16 después)","#ffb779",[])]);
    chart.ventanas=[[d,d+SDR_W,"#5ed6f133"],[d+SDR_D,d+SDR_D+SDR_W,"#ffb77944"]];
    visual+=graph("Comienzo de ventana d","M(d)",[curva(medida,"M(d): parecido entre A y B",colors.sim,d),ejes(0,479,0,1)]);
    chart.active=d;
  }else if(paso===2){
    // M se traza punto a punto; la corrida sobre el umbral crece hasta cerrar la meseta.
    visual=graph("Comienzo de ventana d","M(d)",[curva(medida,"M(d) después del RRC",colors.sim,hasta),umbral,ejes(0,479,0,1)]);
    if(tramo&&hasta>=tramo[0])chart.ventanas=[[tramo[0],Math.min(tramo[1],hasta),hasta>=tramo[1]?"#83e4b833":"#83e4b818"]];
    chart.active=hasta>=(tramo?tramo[1]:480)&&pico!==null?pico:hasta;
  }else if(paso===3){
    // r[n+16] gira de vuelta hasta alinearse con r[n].
    const n=SDR_STF_INICIO+40, a=r[n], b=r[n+SDR_D], giro=-2*Math.PI*estimado*SDR_D/SDR_FS*Math.min(1,u*1.25);
    visual=graph("I","Q",[series(`r[${n}]`,colors.hw,[[0,0],a]),series(`r[${n+16}] sin corregir`,colors.ref,[[0,0],b]),
      series(`r[${n+16}] corrigiéndose`,colors.sim,[[0,0],sdrRotar(b,giro)])],{iq:true});
  }else if(paso===5){
    // Rama de datos: el filtro acoplado avanza sobre la captura corregida desde el LTF; los puntos son las muestras cada 8.
    const x0=inicio-16, x1=inicio+248, corte=Math.round(x0+u*(x1-x0));
    const tramoI=(v,a,b)=>v.slice(a,b+1).map((p,k)=>[a+k,p[0]]);
    const instantes=Array.from({length:32},(_,k)=>inicio+k*8).filter(t=>t<=corte);
    const lim=Math.max(...rx.slice(x0,x1+1).map(p=>Math.abs(p[0])))*1.05;
    visual=graph("Índice de muestra","Componente I",[series("Corregida, sin filtrar",colors.hw,tramoI(rx,x0,x1)),
      series("Después del filtro acoplado",colors.sim,tramoI(ra,x0,corte)),{...series("Muestras cada 8",colors.ref,instantes.map(t=>[t,ra[t][0]])),scatter:true},
      ejes(x0,x1,-lim,lim)]);
    chart.active=corte;
  }else if(paso===6){
    // El giro de cada símbolo del LTF respecto de su referencia, y cómo se aplana al corregir pendiente (CFO fino) y valor medio (fase).
    const g=Math.min(1,u*1.25), grados=p=>sdrAngulo(p)*180/Math.PI;
    const recta=k=>(faseH+2*Math.PI*fino*k*8/SDR_FS)*180/Math.PI;
    visual=graph("Símbolo del LTF","Giro respecto de la referencia [°]",[
      {...series("Medido: recibido × conjugado de la referencia",colors.hw,uk.map((p,k)=>[k,grados(p)])),scatter:true},
      series("Estimación: fase + pendiente",colors.ref,[[0,recta(0)],[63,recta(63)]],true),
      {...series("Después de corregir",colors.sim,uk.map((p,k)=>[k,grados(p)-g*recta(k)])),scatter:true},ejes(0,63,-60,60)]);
  }else{
    // La media plantilla recorre las posiciones; el máximo queda marcado al terminar.
    visual=graph("Posición de la plantilla [muestras]","Magnitud de las dos mitades",[series("Correlación con media LTF",colors.sim,posiciones.slice(0,f+1)),
      ejes(posiciones[0][0],posiciones[76][0],0,Math.max(...posiciones.map(p=>p[1])))]);
    chart.active=f>=fin?inicio:posiciones[f][0];
  }
  // Constelación de los 64 símbolos del LTF, en sus instantes, tal como quedan después de este paso.
  const giro=paso<3?0:paso===3?Math.min(1,u*1.25):1;
  const leidos=simbolos.filter(([t])=>t>=SDR_LTF_INICIO).slice(0,64).map(([t])=>paso===6?procesar(t,Math.min(1,u*1.25)):
    paso===5?ra[t].map(v=>v/escala):sdrRotar(rf[t],-2*Math.PI*estimado*t/SDR_FS*giro).map(v=>v/escala));
  const ideales=[[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b])=>[a*Math.SQRT1_2,b*Math.SQRT1_2]);
  const pocoCFO=Math.abs(sdrControles.cfo)<1000;
  const estado=[
    pocoCFO?"Con el corrimiento del banco los símbolos casi no giran: forman cuatro nubes, rotadas por la fase de la portadora.":"El corrimiento de frecuencia hace girar la fase símbolo a símbolo: los puntos dan vueltas y forman un anillo.",
    "Buscar el STF no toca la señal: los símbolos siguen igual.",
    "Detectar la trama tampoco la cambia: solo dice dónde está.",
    "Al girar la captura en sentido contrario, los símbolos dejan de girar y se agrupan en cuatro nubes, todavía rotadas por una fase común.",
    "Con el inicio del LTF el receptor ya sabe en qué muestras leer cada símbolo; falta el filtro acoplado.",
    "El filtro acoplado deja cada símbolo libre de sus vecinos en su instante. Quedan la fase común y un residuo de frecuencia: los corrige el paso siguiente.",
    "Con el residuo de frecuencia y la fase corregidos, cada símbolo cae sobre su punto QPSK: la señal queda lista para decidir los bits."][paso];
  const constelacion=`<p class="sdr-subtitulo">Símbolos QPSK en sus instantes, después de este paso</p>`+
    graph("I","Q",[{...series("Símbolos del LTF",colors.sim,leidos),scatter:true},{...series("Puntos QPSK",colors.ref,ideales),scatter:true}],{iq:true})+
    sdrNota(estado+(paso<5?" Para mostrarlo se pasan por el RRC y se leen en los instantes verdaderos; el receptor los conoce recién al ubicar el LTF.":""));
  // Al final: un símbolo de datos a la entrada, después del filtro y después de sincronizar.
  let ejemplo="";
  if(paso===6){
    const [t,ideal]=simbolos.find(([t])=>t>=SDR_LTF_INICIO+512+24), ent=r[t].map(v=>v/escala), fil=ra[t].map(v=>v/escala), sal=procesar(t);
    const err=p=>num(Math.hypot(p[0]-ideal[0],p[1]-ideal[1]),2);
    ejemplo=`<p class="sdr-subtitulo">Un símbolo de datos, de punta a punta (muestra ${t})</p>`+
      graph("I","Q",[series("Entrada",colors.hw,[[0,0],ent]),series("Después del filtro acoplado",colors.ref,[[0,0],fil]),series("Después de sincronizar",colors.sim,[[0,0],sal]),
        {...series("Símbolo enviado",colors.modelo,[ideal]),scatter:true}],{iq:true})+
      tabla(["Etapa","I + jQ","Distancia al enviado"],[["Enviado",sdrComplejo(ideal),"—"],["Entrada",sdrComplejo(ent),err(ent)],
        ["Después del filtro acoplado",sdrComplejo(fil),err(fil)],["Después de sincronizar",sdrComplejo(sal),err(sal)]])+
      sdrNota("Valores normalizados a la escala QPSK (±0,707). A la entrada el símbolo está mezclado con sus vecinos y el ruido. El filtro acoplado lo aísla de sus vecinos, pero sigue girado por la fase y el residuo de frecuencia, así que todavía puede caer lejos. Alinear lo devuelve a su lugar.");
  }
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))",{llaves:ramas,pasos:{"llave-det":0,"llave-dat":3}})+visual+sdrPasoPaquete(...textos)+constelacion+ejemplo+
    sdrNota("Captura sintética con los parámetros del receptor del retorno: STF en la muestra 250, LTF en la 506. El CFO y el ruido se eligen arriba.");
}
function sdrLTF(paso,vista){
  const {rx,ra:rxf,plantilla,ltf}=sdrCaptura(), ini=SDR_LTF_INICIO;
  const correl=(d)=>{
    let a=0,b=0;
    plantilla.forEach((t,i)=>{a+=realComplejo(t,rx[d+i]);b+=imagComplejo(t,rx[d+i]);});
    return [a,b];
  };
  const inicio=ini-38, d=inicio+paso;
  const valores=Array.from({length:77},(_,i)=>{
    const j=inicio+i;
    return [j,Math.hypot(...correl(j))+Math.hypot(...correl(j+256))];
  });
  const encontrado=valores.reduce((a,b)=>a[1]>b[1]?a:b)[0];
  if(vista!=="tiempo"){
    const refs=Array.from({length:64},(_,i)=>ltf[i%32]);
    const z=refs.map((_,i)=>rxf[encontrado+i*8]);
    const u=z.map((p,i)=>[realComplejo(refs[i],p),imagComplejo(refs[i],p)]);
    const estimacion=retardo=>{
      const suma=[0,0];
      for(let k=0;k<u.length-retardo;k++){
        suma[0]+=realComplejo(u[k],u[k+retardo]);
        suma[1]+=imagComplejo(u[k],u[k+retardo]);
      }
      return sdrAngulo(suma)*SDR_FS/(2*Math.PI*retardo*8);
    };
    const corto=estimacion(8), largo=estimacion(32), salto=SDR_FS/(32*8);
    const fino=largo+salto*Math.round((corto-largo)/salto);
    if(vista==="frecuencia"){
      const cortoActivo=paso===0;
      return enumSDR([["Retardo de 8 símbolos",num(corto,0)+" Hz"],["Retardo de 32 símbolos",num(largo,0)+" Hz antes de ajustar el alias"],["CFO fino",num(fino,0)+" Hz"]],paso)+
        graph("Símbolo del LTF","Fase [°]",[series("Recibido × conjugado de la referencia",colors.hw,u.map((p,i)=>[i,sdrAngulo(p)*180/Math.PI])),
          series("Estimación fina (pendiente)",colors.sim,sample(0,63,64,i=>sdrAngulo(u[0])*180/Math.PI+360*fino*i*8/SDR_FS),true)])+
        sdrNota(cortoActivo?"El retardo corto da una primera estimación con mayor rango.":"El retardo largo acumula más giro. La primera estimación permite elegir la vuelta correcta.");
    }
    const corregida=z.map((p,i)=>sdrRotar(p,-2*Math.PI*fino*i*8/SDR_FS)), h=[0,0];
    corregida.forEach((p,i)=>{h[0]+=realComplejo(refs[i],p);h[1]+=imagComplejo(refs[i],p);});
    const ang=sdrAngulo(h), ref=refs[paso], p=corregida[paso], final=sdrRotar(p,-ang);
    return campos([["Símbolo",paso],["Fase residual",sdrFase(h)],["Corrección","Rotar en sentido opuesto"]])+
      graph("I","Q",[series("Plantilla LTF",colors.ref,[[0,0],ref]),series("Recibida tras corregir CFO",colors.hw,[[0,0],p]),series("Después de alinear fase",colors.sim,[[0,0],final])],{iq:true});
  }
  const grafica=graph("Posición de la plantilla [muestras]","Magnitud combinada",[series("Dos mitades del LTF",colors.sim,valores)]);
  chart.active=d;
  return campos([["Ventana en","muestra "+d],["Inicio encontrado","muestra "+encontrado]])+grafica+
    sdrNota("Acá la comparación es contra una plantilla conocida. El máximo alinea las dos mitades y permite extraer los símbolos.");
}

function sdrPulso(t, span){
  const a=.35;
  if(Math.abs(t)>span/2)return 0;
  if(t===0)return 1+a*(4/Math.PI-1);
  if(Math.abs(Math.abs(t)-1/(4*a))<1e-10){
    const w=Math.PI/(4*a);
    return a/Math.SQRT2*((1+2/Math.PI)*Math.sin(w)+(1-2/Math.PI)*Math.cos(w));
  }
  const w=Math.PI*t;
  return (Math.sin(w*(1-a))+4*a*t*Math.cos(w*(1+a)))/(w*(1-(4*a*t)**2));
}
function sdrOnda(paso){
  // src/cda/modulacion/mapeo.py: el primer bit de cada par fija el signo de Q y el segundo el de I (0 → +, 1 → −).
  // trama.py: conformar con RRC y dividir por el pico de I o Q del lote. radio.py: × 2¹⁴ cuentas × backoff.
  const man=isMan(), span=sdrControles.span, L=man?40:8, margen=10**(sdrControles.bo/20);
  const bitsQPSK=man?[]:sdrPaqueteReal().blanco.slice(64,76); // bits 64 a 75, dentro de los datos: aparecen los cuatro pares
  const simI=man?[1,-1,1,1,-1,1]:Array.from({length:6},(_,k)=>(1-2*bitsQPSK[2*k+1])/Math.SQRT2);
  const simQ=man?[1,-1,-1,1,1,-1]:Array.from({length:6},(_,k)=>(1-2*bitsQPSK[2*k])/Math.SQRT2);
  const muestras=sim=>Array.from({length:6*L},(_,i)=>[i/L,i%L===0?sim[i/L]:0]);
  const taps=Array.from({length:span*L+1},(_,i)=>sdrPulso(i/L-span/2,span));
  const divisor=man?taps.reduce((s,x)=>s+x,0):Math.hypot(...taps);
  const ponderar=(sim,x)=>sim.reduce((s,v,k)=>s+v*sdrPulso(x-k,span),0)/divisor;
  const portadora=x=>.5*taps.reduce((s,v,k)=>{
    const n=Math.round(x*L)+span*L/2-k;
    return n>=0&&n<6*L?s+v:s;
  },0)/divisor;
  const brutoI=sample(-span/2,6+span/2,(6+span)*L+1,x=>man?portadora(x):ponderar(simI,x));
  const brutoQ=sample(-span/2,6+span/2,(6+span)*L+1,x=>ponderar(simQ,x)*(man?Math.sqrt(3)/2*L:1));
  const pico=Math.max(...[...brutoI,...brutoQ].map(([,v])=>Math.abs(v)));
  const escalar=(onda,ganancia)=>onda.map(([x,y])=>[x,paso===4?Math.round(y*ganancia):y*ganancia]);
  const crudo=paso===0?{i:simI.map((v,k)=>[k,v]),q:simQ.map((v,k)=>[k,v])}:
    paso===1?{i:muestras(simI),q:muestras(simQ)}:{i:brutoI,q:brutoQ};
  const ganado=paso===4?16384*margen/pico:paso===3?1/pico:1;
  const cuentas=Math.round(16384*margen);
  // Etapas como campos de la trama: [clave, nombre, valor, detalle]. La posición del campo es el paso.
  const etapas=[["entrada","Entrada",man?"mitades":"Gray",man?"Manch.":"2 b/sím"],
    ["grilla","Grilla","× "+L,"muestras"],
    ["pulsos","Pulsos",`${span*L+1} coef.`,`span ${span}`],
    ["escala","Escala","pico = 1","÷ pico"],
    ["salida","Salida",sdrMiles(cuentas),"cuentas"]];
  const fila=sdrFilaCampos(etapas.map(([clave,nombre,valor,detalle],i)=>[clave,nombre,null,detalle,i<=paso?valor:"&nbsp;",
      [i<=paso?"":"pend",i===paso?"activo":""].join(" ")]),
    {columnas:"repeat(5,minmax(0,1fr))",pasos:Object.fromEntries(etapas.map(([clave],i)=>[clave,i]))});
  const pares=Array.from({length:6},(_,k)=>`${bitsQPSK[2*k]}${bitsQPSK[2*k+1]}`);
  const textos=man?null:[
    [`Tomamos 12 bits del paquete blanqueado (posiciones 64 a 75, dentro de los datos), de a dos: <code>${pares.join(" ")}</code>. El primero fija el signo de Q y el segundo el de I: 0 es +, 1 es −.`,
      `con Gray, los símbolos vecinos difieren en un solo bit. El error más probable, confundir un símbolo con su vecino, cuesta un bit y no dos.`],
    [`Ponemos un símbolo cada 8 muestras y ceros entre medio: 1,024 Mbaudios × 8 = 8,192 Mmuestras/s.`,
      `el filtro necesita varias muestras por símbolo para dibujar el pulso. 8 es el L del Lab 2.`],
    [`Cada símbolo se reemplaza por un pulso de raíz de coseno alzado con β = 0,35 y ${span} símbolos de largo (${span*L+1} coeficientes).`,
      `el pulso ocupa 1,024 × 1,35 ≈ 1,38 MHz. Con el mismo filtro en el receptor, en el instante de decisión cada símbolo no recibe aporte de sus vecinos.`],
    [`Dividimos por el pico mayor de I o Q: el pico queda en 1. En el código se hace sobre todo el lote; acá, sobre los 6 símbolos del ejemplo.`,
      `así la amplitud no depende de los datos ni del span. El nivel lo fijan después el backoff y la ganancia de TX.`],
    [`Multiplicamos por 2¹⁴ = 16\u202f384 cuentas, el fondo de escala de <code>tx()</code>, y por el backoff de ${num(sdrControles.bo,0)} dB: el pico queda en ${sdrMiles(cuentas)} cuentas.`,
      `0 dB usa toda la escala del DAC. Un backoff negativo deja margen de pico, pero baja la energía que llega al receptor.`]
  ][paso];
  return fila+
    graph(man?"Períodos de media celda":"Períodos de símbolo",paso===4?"Cuentas TX":"Amplitud relativa",[
      ...(man&&paso<2?[]:[series(man?"I · portadora residual":"I",colors.sim,escalar(crudo.i,ganado))]),
      series(man?"Q · datos Manchester":"Q",colors.hw,escalar(crudo.q,ganado))
    ])+(textos?sdrPasoPaquete(...textos):"")+
    (!man&&paso===2?sdrFotoAnalizador("qpsk","Nuestras tramas QPSK en el analizador · span 5 MHz · RBW 30 kHz: meseta de ≈ 1,4 MHz entre los marcadores, ≈ 27 dB sobre el piso"):"")+
    sdrNota(`Pico del ejemplo antes de normalizar: ${num(pico,3)}. Fuentes: <code>src/cda/modulacion/mapeo.py</code>, <code>src/cda/sdr/trama.py</code> y <code>src/cda/sdr/radio.py</code>. Sigue: el emulador y el banco.`);
}
function sdrPorQueOnda(){
  return tabla(["Etapa","Valor","Por qué ese valor"],[
    ["Entrada","Gray<br>2 bits/sím","Los símbolos vecinos difieren en un solo bit: el error más probable, confundir un símbolo con su vecino, cuesta un bit y no dos. Es el mapeo QPSK de los labs."],
    ["Grilla","8 muestras<br>por símbolo","El L = 8 del Lab 2: 1,024 Mbaudios × 8 = 8,192 Mmuestras/s, la frecuencia de muestreo del Pluto."],
    ["Pulsos","β 0,35<br>span 6","El roll-off del Lab 2: ocupa 1,024 × 1,35 ≈ 1,38 MHz, y el Anritsu midió una meseta de 1,4 MHz. El span 6 sale del barrido S6 (vista Span del RRC)."],
    ["Escala","pico = 1","Se divide por el pico mayor de I o Q de todo el lote: la amplitud no depende de los datos ni del span."],
    ["Salida","2¹⁴ cuentas<br>backoff 0 dB","2¹⁴ es el fondo de escala de <code>tx()</code>. Un backoff mayor que 0 dB saturaría el DAC y el código lo rechaza. 0 dB sale del barrido S7 (sección Backoff en el emulador y en el banco físico)."]
  ])+sdrNota("Fuentes: <code>src/cda/sdr/parametros.py</code>, <code>src/cda/modulacion/mapeo.py</code>, <code>src/cda/sdr/trama.py</code>, <code>src/cda/sdr/radio.py</code> y los barridos S6 y S7.");
}
function sdrSpanRRC(){
  // Barrido S6 por aire, QPSK, bloque de 1024 bits. Trabajo: TX −10 dB. Borde: TX −40 dB.
  const fila=(et,v)=>[et,...v];
  return `<div class="sdr-compromiso">`+tabla(["Span","4","6","10"],[
      fila("Coeficientes RRC",["33","49","81"]),
      fila("Eb/N0 por EVM · −10 dB",["15,6 dB","17,9 dB","17,1 dB"]),
      fila("Errores · −40 dB",["30 / 51\u202f200","32 / 51\u202f200","114 / 51\u202f200"])
    ])+`</div>`+
    tarjeta(`<p class="sdr-que"><strong>Span más largo:</strong> el pulso se parece más al RRC ideal, pero la cola de cada trama crece.</p>
      <p class="sdr-que"><strong>Span más corto:</strong> trama más corta, pero el pulso truncado deja interferencia entre símbolos.</p>
      <p class="sdr-porque"><strong>Elegimos 6:</strong> tuvo la mejor EVM con buena señal. Cerca del límite, 4 y 6 quedaron casi iguales y 10 empeoró. Coincide con el cálculo de ISI del Lab 2.</p>`)+
    sdrNota("Barrido S6 por aire: QPSK, bloque de 1024 bits, ganancia TX −10 dB (trabajo) y −40 dB (borde). El backoff tiene su propia sección.");
}
// --- Secciones del capítulo «De la forma de onda a la potencia recibida» (retorno QPSK) ---
function sdrNormalizar(paso){
  // src/cda/sdr/trama.py: construir_lote divide por el pico común de I o Q. src/cda/sdr/radio.py: × 2¹⁴ × 10^(backoff/20).
  const esc=sdrControles.escala, bo=sdrControles.bo, g=10**(bo/20), cuentas=Math.round(16384*g);
  const onda=t=>.75*Math.sin(12*t)+.25*Math.cos(5*t);   // curva ilustrativa
  const base=sample(0,2,130,onda), max=Math.max(...base.map(([,v])=>Math.abs(v)));
  const norm=base.map(([t,v])=>[t,v/max]);
  const limite=(v,et)=>series(et,"#7d8aa3",[[0,v],[2,v]],true);
  const etapas=[["n-cruda","Salida RRC",`pico ${num(esc,2)}`,"según datos"],["n-norm","Normalizada","pico 1","÷ pico"],
    ["n-fondo","Escala","16\u202f384","× 2¹⁴"],["n-bo","Backoff",sdrMiles(cuentas),`${num(bo,0)} dB`]];
  const fila=sdrFilaCampos(etapas.map(([clave,nombre,valor,detalle],i)=>[clave,nombre,null,detalle,i<=paso?valor:"&nbsp;",
      [i<=paso?"":"pend",i===paso?"activo":""].join(" ")]),
    {columnas:"repeat(4,minmax(0,1fr))",pasos:Object.fromEntries(etapas.map(([clave],i)=>[clave,i]))});
  const enCuentas=paso>=2;
  const curvas=enCuentas?[limite(16384,"Fondo de escala"),limite(-16384,""),series("Normalizada × 2¹⁴",colors.modelo,norm.map(([t,v])=>[t,16384*v])),
      ...(paso===3?[series("Con backoff",colors.sim,norm.map(([t,v])=>[t,16384*g*v]))]:[])]:
    [limite(1,"Límite si se enviara directo"),limite(-1,""),series("Salida del filtro",colors.ref,norm.map(([t,v])=>[t,v*esc])),
      ...(paso===1?[series("Normalizada",colors.modelo,norm)]:[])];
  const textos=[
    [`La forma de onda sale del filtro RRC con un pico de ${num(esc,2)}. Ese valor no lo elegimos: depende de los datos y del span.`,
      `si la mandáramos así a 2¹⁴ cuentas, un pico mayor que 1 recortaría en el DAC y uno menor desperdiciaría escala.`],
    [`Dividimos por el pico mayor de I o Q de todo el lote: el pico queda en 1.`,
      `la amplitud deja de depender del contenido. Todas las tramas del lote se dividen por el mismo número, así ninguna sale más fuerte que otra.`],
    [`Multiplicamos por 2¹⁴ = 16\u202f384 cuentas, el fondo de escala de <code>tx()</code>.`,
      `el pico llega justo al fondo de escala del DAC sin pasarse.`],
    [`El backoff multiplica por 10^(${num(bo,0)}/20): el pico queda en ${sdrMiles(cuentas)} cuentas.`,
      bo===0?`con 0 dB el pico queda en el fondo de escala. Es lo que usamos: cerca del límite del enlace dio la menor BER (barrido S7). El código rechaza un backoff mayor que 0 dB porque saturaría el DAC.`:
        `deja margen de pico, pero con la ganancia de TX fija la potencia transmitida baja los mismos ${num(-bo,0)} dB. El código rechaza un backoff mayor que 0 dB porque saturaría el DAC.`]
  ][paso];
  return fila+graph("Tiempo relativo",enCuentas?"Cuentas TX":"Amplitud relativa",curvas)+sdrPasoPaquete(...textos)+
    sdrNota("La curva es ilustrativa; las operaciones son las de <code>src/cda/sdr/trama.py</code> (<code>construir_lote</code>) y <code>src/cda/sdr/radio.py</code>.");
}
const SDR_FORMA_DB=-0.745;   // 10·log de la potencia activa de una trama QPSK con pico 1 (factores_forma, src/cda/sdr/radio.py)
const sdrDb=v=>(v<0?"−":"+")+num(Math.abs(v),v%1?2:0)+" dB", sdrDbm=v=>(v<0?"−":"")+num(Math.abs(v),1)+" dBm";
const sdrPtx=()=>7+sdrControles.txdb+sdrControles.bo+SDR_FORMA_DB;
function sdrFilaPasos(etapas,paso,columnas,extra={}){
  return sdrFilaCampos(etapas.map(([clave,nombre,valor,detalle,clase=""],i)=>[clave,nombre,null,detalle,i<=paso?valor:"&nbsp;",
      [clase,i<=paso?"":"pend",i===paso?"activo":""].join(" ")]),
    {columnas,...extra,pasos:{...Object.fromEntries(etapas.map(([clave],i)=>[clave,i])),...(extra.pasos||{})}});
}
function sdrPotenciaTX(paso){
  // Transmisor: solo el nivel de la señal. La pérdida y la entrada al RX están en el canal (Emulador y banco).
  const tx=sdrControles.txdb, bo=sdrControles.bo, ptx=sdrPtx();
  const etapas=[["p-fs","Referencia","7 dBm","fondo escala"],["p-tx","Ganancia TX",sdrDb(tx),"perilla"],["p-bo","Backoff",sdrDb(bo),"digital"],
    ["p-forma","Forma",sdrDb(SDR_FORMA_DB),"media / pico"],["p-rx","Salida TX",sdrDbm(ptx),"potencia"]];
  const fila=sdrFilaPasos(etapas,paso,"repeat(5,minmax(0,1fr))",{pasos:{"llave-total":4},
    llaves:paso===4?[[1,-1,`7 ${tx<0?"−":"+"} ${num(Math.abs(tx),0)} ${bo<0?"−":"+"} ${num(Math.abs(bo),0)} − 0,745 = ${sdrDbm(ptx)}`,"total"]]:[]});
  const textos=[
    [`Partimos de 7 dBm: la potencia de un tono a fondo de escala de <code>tx()</code> con la ganancia de TX en 0 dB.`,
      `es la referencia del modelo, marcada como estimación en <code>src/cda/sdr/radio.py</code>. La calibración por aire mide la referencia junto con la pérdida, no cada una por separado.`],
    [`Sumamos la ganancia de TX: ${sdrDb(tx)}.`,
      `es la perilla que movimos en el banco. En el barrido S1 el transmisor fue lineal dentro de ±1 dB entre −20 y 0 dB.`],
    [`Sumamos el backoff: ${sdrDb(bo)}.`,
      `escala la amplitud digital, así que cada dB de backoff es un dB menos de potencia transmitida.`],
    [`Restamos 0,745 dB: la potencia media de la trama con pico 1 en I o Q.`,
      `la referencia es un tono, cuya potencia es igual a su pico. La trama QPSK filtrada tiene picos más altos que su media: con el mismo pico lleva menos potencia. El valor sale de <code>factores_forma</code>.`],
    [`El transmisor entrega ${sdrDbm(ptx)} mientras dura la trama.`,
      `es el nivel con el que la señal sale al canal. Lo que pasa después, la pérdida y el ruido del receptor, se ve en Emulador y banco, «Modelo de radio».`]
  ][paso];
  return fila+graph("Ganancia TX [dB]","Potencia de salida [dBm]",[series("Salida del TX",colors.sim,sample(-55,0,56,gt=>7+gt+bo+SDR_FORMA_DB)),
      {...series("Punto elegido",colors.ref,[[tx,ptx]]),scatter:true}])+sdrPasoPaquete(...textos)+
    sdrNota("Retorno QPSK a 915 MHz. Fuente: <code>src/cda/sdr/radio.py</code> (<code>presupuesto</code>, <code>factores_forma</code>).");
}
// Secciones del capítulo del transmisor que en el retorno se muestran en el canal (Modelo de radio).
function sdrSeccionOculta(c,i){return isMan()?(i>0&&[4,10,15,19].includes(c)):((c===15&&i===3)||(c===10&&i===1)||(c===4&&i===1));}
function sdrTituloSeccion(c,i,t){return c===15&&i===2&&!isMan()?"Potencia de salida del TX":t;}
function sdrBackoffBancos(){
  const ensayos=s7.filter(p=>p.ganancia_tx_db===-40).sort((a,b)=>b.backoff_db-a.backoff_db);
  const banco={0:[50,3.7e-4],"-3":[48,1.1e-2],"-6":[40,7.1e-2]};
  const emulador=f=>series("Emulador calibrado",colors.sim,ensayos.map(p=>[p.backoff_db,f(p)]));
  const fisico=i=>series("Banco físico",colors.hw,[0,-3,-6].map(b=>[b,i?banco[b][1]:2*banco[b][0]]));
  const fila=(et,v)=>[et,...v];
  return graph("Backoff [dB]","Detección [%]",[emulador(p=>100*p.detectadas/p.lecturas),fisico(0)])+
    graph("Backoff [dB]","BER",[emulador(p=>p.ber),fisico(1)],{log:true})+
    `<div class="sdr-compromiso c2">`+tabla(["Backoff",...ensayos.map(p=>num(p.backoff_db,0)+" dB")],[
      fila("Emulador · detección",ensayos.map(p=>p.detectadas+"/"+p.lecturas)),
      fila("Emulador · BER",ensayos.map(p=>yprob(p.ber))),
      fila("Banco · detección",ensayos.map(p=>banco[p.backoff_db]?banco[p.backoff_db][0]+"/50":"—")),
      fila("Banco · BER",ensayos.map(p=>banco[p.backoff_db]?yprob(banco[p.backoff_db][1]):"—"))
    ])+`</div>`+
    tarjeta(`<p class="sdr-que"><strong>Más backoff:</strong> el pico queda más lejos de la saturación.</p>
      <p class="sdr-que"><strong>Menos backoff:</strong> con la ganancia de TX fija, llega más energía por bit al receptor.</p>
      <p class="sdr-porque"><strong>Elegimos 0 dB:</strong> en los dos entornos dio la menor BER y la mayor detección. La tendencia coincide; el banco quedó peor que el emulador en valor absoluto. Si hiciera falta margen de pico, conviene bajar la ganancia de TX y comparar a igual potencia recibida.</p>`)+
    sdrNota("Barrido S7 con ganancia TX −40 dB, el borde del enlace. Emulador: 150 lecturas por punto, incluye −12 dB. Banco: 50 lecturas por punto.");
}
const SDR_TX_SECCIONES={1:[["Normalizar y aplicar backoff",4,sdrNormalizar]],2:[["Del DAC a la salida del TX",5,sdrPotenciaTX]],4:[["Emulador y banco",1,sdrBackoffBancos]]};
function sdrIda(paso){
  const bit=sdrControles.bitManchester, off=sdrControles.portadora, ang=sdrControles.fase*Math.PI/180;
  const fase=t=>off?2*Math.PI*off*t:0; // t en milisegundos y off en kHz
  const mitades=bit?[.866,-.866]:[-.866,.866];
  const iAntes=sample(0,.02,120,t=>.5*Math.cos(fase(t)+ang));
  const girado=sdrRotar([off?.5:0,mitades[0]],ang);
  const nombrePasos=[["Captura",off?"Portadora en la FI":"Portadora en continua"],["Quitar continua",off?"La portadora se conserva":"La portadora se pierde"],["Bajar FI",off?"Mezcla digital a 200 kHz":"La señal ya está en banda base"],["Orientar fase",off?"Portadora en I y datos en Q":"Falta la referencia de fase"]];
  const escena=paso<2?graph("Tiempo [ms]","I de la portadora",[series("Antes de quitar continua",colors.hw,iAntes),
    ...(paso===1?[series("Después de quitar continua",colors.sim,iAntes.map(([t,v])=>[t,off?v:0]))]:[]) ]):
    graph("I","Q",[
      series("Portadora después de bajar FI",colors.hw,[[0,0],off?sdrRotar([.5,0],ang):[0,0]]),
      series("Ejemplo de símbolo antes de alinear fase",colors.ref,[[0,0],girado]),
      ...(paso===3&&off?[series("Ejemplo de símbolo con portadora en I",colors.sim,[[0,0],[.5,mitades[0]]])]:[])
    ],{iq:true});
  return campos([["Sintonía RX",off?"914,8 MHz":"915 MHz"],["Portadora en la captura",off+" kHz"],["Fase a corregir",sdrControles.fase+"°"]])+
    enumSDR(nombrePasos,paso,true)+escena+
    (paso===3?tabla(["Bit","Mitades útiles tras orientar I/Q","Promedio ideal de datos"],[[bit,off?mitades.join(" → "):"Falta referencia de fase",0]]):"")+
    sdrNota("Se quita la continua antes de bajar la FI. El promedio móvil después de corregir frecuencia conserva la referencia de fase.");
}
function sdrMarcador(paso){
  const bitsDeHex=hex=>Array.from(hex).flatMap(c=>parseInt(c,16).toString(2).padStart(4,"0").split("").map(Number));
  const conocido=bitsDeHex("352EF853352EF853FAF320");
  const captura=[...bitsDeHex("ED03"),...conocido,...bitsDeHex("58BD0F")];
  const mitad=bits=>bits.flatMap(b=>b?[1,-1]:[-1,1]);
  const ref=mitad(conocido);
  const rx=mitad(captura).map((v,i)=>v+.2*sdrDato(i,8));
  const correlacion=Array.from({length:rx.length-ref.length+1},(_,d)=>{const r=rx.slice(d,d+ref.length);
    return [d,r.reduce((s,v,i)=>s+v*ref[i],0)/(Math.hypot(...r)*Math.hypot(...ref))];});
  const resultado=graph("Inicio de ventana [medios bits]","Correlación normalizada",[
    series("Idle + ASM frente a la señal recibida",colors.sim,correlacion),
    series("Umbral 0,5",colors.hw,[[0,.5],[correlacion.length-1,.5]],true)
  ]);
  chart.active=paso;
  const forma=graph("Desplazamiento relativo [medios bits]","Q tras orientar la fase",[
    series("Primeras mitades de la plantilla",colors.ref,ref.slice(0,16).flatMap((v,i)=>[[i,v],[i+1,v]])),
    series("Ventana observada",colors.sim,rx.slice(paso,paso+16).flatMap((v,i)=>[[i,v],[i+1,v]]))
  ]);
  return campos([["Idle","352EF853 · dos veces"],["ASM","FAF320"],["Correlación",num(correlacion[paso][1],3)]])+forma+resultado+
    sdrNota("Ejemplo reducido a una observación por mitad. El banco correlaciona contra la forma de onda conocida y busca la posición con mayor coincidencia.");
}
function sdrVerificar(paso,fuente){
  // Se invierte el último bit de seq; el XOR del blanqueo deja el error en la misma posición.
  const P=sdrPaqueteReal(), k=15, malo=P.plano.map((b,i)=>i===k?b^1:b);
  const recalculado=sdrHex16(sdrUint(sdrCRCBits(malo.slice(0,P.B-16)),16)), recibido=sdrHex16(sdrUint(P.crc,16));
  const seqMalo=parseInt(malo.slice(0,16).join(""),2);
  const textos=[
    [`El transmisor calcula el CRC sobre ${sdrMiles(P.B-16)} bits y lo agrega: ${recibido}.`,`el CRC viaja junto con lo que protege.`],
    [`En el canal se invierte un bit de seq: el paquete ${P.seq} llega como ${seqMalo}. El CRC adjunto no cambia.`,`un error en la cabecera es tan grave como uno en los datos: guardaría el tramo en otro lugar.`],
    [`El receptor quita el blanqueo y recalcula: obtiene ${recalculado}, pero recibió ${recibido}.`,`cualquier cambio en los bits cubiertos cambia el resto de la división.`],
    [`No coinciden: la copia se descarta y el paquete ${P.seq} se espera en la próxima repetición del lote.`,`es mejor perder una copia que escribir un tramo en el lugar equivocado.`]
  ][paso];
  return sdrDiagramaPaquete(P,{pasos:{"llave-crc":0,seq:1,crc:2},
      ver:["seq","total","nbits","datos","relleno","crc"],activo:paso===1?"seq":paso>=2?"crc":"",
      llaveCRC:true,bits:paso>=1?malo:P.plano,alterado:paso>=1?k:-1})+sdrPasoPaquete(...textos,...(fuente?[fuente]:[]))+
    sdrNota(`Paquete ${P.seq} de ${P.N} · CRC-16/CCITT-FALSE, valores en hexadecimal.`);
}
function sdrDuracion(paso){
  const casos=[[.512,.69,53],[1.024,1.3824,26.5],[2.048,2.76,13.25]];
  const [rs,banda,tiempo]=casos[paso];
  return campos([["Tasa de símbolos",num(rs,3)+" Msímbolos/s"],["Banda nominal",num(banda,4)+" MHz"],["Una pasada continua","≈ "+num(tiempo)+" s"]])+
    graph("Tasa de símbolos [Msímbolos/s]","Duración [s]",[series("Cálculo: una pasada",colors.sim,casos.map(([r,,t])=>[r,t]))])+
    sdrNota("Mantiene ocho muestras por símbolo. La duración incluye las tramas en el aire, sin contabilizar relecturas ni procesamiento.");
}
function sdrEnsayo(paso){
  // Ejemplo didáctico: 40 tramas con carga conocida; el receptor de prueba compara bit a bit.
  const detecciones=paso===0?40:8, errores=paso===2?32:0, bits=1024*detecciones;
  const etapas=[["e-tx","TX","40 tramas","carga conocida"],["e-rx","Detección","8 / 40","20 %"],["e-ber","BER",yprob(32/8192),"32 / 8\u202f192 bits"]];
  const fila=sdrFilaCampos(etapas.map(([clave,nombre,valor,detalle],i)=>[clave,nombre,null,detalle,i<=paso?valor:"&nbsp;",
      [i<=paso?"":"pend",i===paso?"activo":""].join(" ")]),
    {columnas:"repeat(3,minmax(0,1fr))",pasos:Object.fromEntries(etapas.map(([clave],i)=>[clave,i]))});
  const textos=[
    ["El transmisor repite 40 tramas con una carga de bits que el receptor ya conoce.",
      "como la carga es conocida, el receptor puede contar los errores bit a bit sin depender del CRC."],
    ["En este ejemplo el receptor encuentra el STF en 8 de las 40 tramas: detección del 20 %.",
      "una trama sin detectar no aporta bits a la BER. Por eso la detección y la BER se informan por separado."],
    [`Compara los 8 × 1024 = 8\u202f192 bits demodulados con los conocidos: 32 errores, BER ${yprob(32/8192)}.`,
      "la BER se calcula solo sobre tramas detectadas. Con pocas tramas detectadas hay pocos bits comparados y la BER es poco precisa."]
  ][paso];
  return fila+graph("Trama transmitida","Resultado de detección",[
      {...series("Detectada",colors.sim,Array.from({length:detecciones},(_,i)=>[i+1,1])),scatter:true},
      {...series("Sin detectar",colors.hw,Array.from({length:40-detecciones},(_,i)=>[detecciones+i+1,0])),scatter:true}
    ])+sdrPasoPaquete(...textos)+
    sdrNota("Ejemplo didáctico con números redondos. En los barridos se usaron 50 tramas por punto en el banco y 20 o 150 en el emulador.");
}
// --- Bloque «Emulador y banco» (retorno QPSK) ---
// Calibración: packages/pluto-emu/src/plutoemu/perfiles.py (CALIBRACION["qpsk"]) y la calibración del emulador (CALIBRACION en plutoemu/perfiles.py).
const SDR_CAL="la calibración del emulador (<code>CALIBRACION</code> en <code>packages/pluto-emu/src/plutoemu/perfiles.py</code>)";
const SDR_S1="barrido S1 del retorno";
function sdrCanalEmulado(paso){
  // Lo que copia el emulador calibrado (packages/pluto-emu/src/plutoemu/perfiles.py, CALIBRACION["qpsk"]) y lo que no copia.
  const etapas=[["m-perdida","Pérdida","65,17 dB","S1 por aire"],["m-piso","Piso RX","−40,34 dBFS","TX apagado"],
    ["m-ruidotx","Ruido TX","≤ −37 dB","cota"],["m-canal","Canal","5 coef.","tilt 2,5 dB"],
    ["m-cfo","CFO","0,11 Hz","cristal común"],["m-iq","IQ","2,70°","imagen −32,5 dB"],["m-falta","No copia","3 efectos","ver paso"]];
  const curva=(filas,et,color)=>series(et,color,filas.filter(r=>r[5]!==null).map(r=>[r[0],r[5]]));
  const textos=[
    ["El emulador resta la pérdida medida entre la salida del TX y la entrada del RX: 65,17 dB.",
      "fija cuánta potencia llega al receptor. Con ella el emulador ubica el codo de detección en la misma ganancia de TX que el banco.",
      `${SDR_CAL} → <code>perdida_db.qpsk</code>: mediana de 4 puntos del barrido ${SDR_S1}, con TX de −30 a −15 dB y desvío de 0,57 dB.`],
    ["Suma ruido para que, con el TX apagado, el receptor vea el mismo piso que el Pluto+: −40,34 dBFS con ganancia de RX 60 dB. El emulador da −40,36 dBFS.",
      "es contra lo que compite la señal. Si el piso no coincide, la Eb/N0 del emulador no se puede comparar con la del banco.",
      `${SDR_CAL} → <code>hw.qpsk</code> (captura de falsas detecciones del banco); emulador: barrido S1 del emulador (<code>presentacion/sdr-datos.js</code>).`],
    ["Agrega el ruido propio del transmisor, como mucho −37 dB por debajo de la señal.",
      "pone un techo a la Eb/N0 por EVM: aunque se suba la ganancia de TX, en el banco no pasó de unos 18 dB. Es una cota superior, no una medida directa.",
      `${SDR_CAL} → <code>ruido_tx_rel_db.qpsk</code>: exceso de densidad espectral entre 3,0 y 3,7 MHz en el barrido S1 con TX −10 dB.`],
    ["Pasa la señal por un filtro de 5 coeficientes con la respuesta medida en la banda, que cae unos 2,5 dB de punta a punta.",
      "la banda no es plana. Con este filtro el modelo predice una EVM de −22,7 dB; el banco midió −20,5 dB, así que el emulador sigue siendo un poco optimista.",
      `${SDR_CAL} → <code>canal_en_banda.qpsk</code> y <code>piso_evm.qpsk</code> (EVM medida −20,52 dB).`],
    ["Corre la frecuencia 0,11 Hz entre TX y RX.",
      "el TX y el RX del Pluto+ comparten el cristal, así que el corrimiento entre ellos es casi nulo; el receptor estimó 0,9 ± 0,6 Hz. Respecto de 915 MHz el cristal sí se corre: el analizador vio la fuga de LO en 914,997\u202f745 MHz, −2,46 ppm, pero el TX y el RX se corren juntos.",
      `${SDR_CAL} → <code>tono250.cfo_hz</code>; capturas <code>qpsk_915_1r1t_*</code>; foto del analizador del 14/12/2026, 10:48, span 10 kHz, RBW 100 Hz.`],
    ["Desbalancea I y Q: 0,042 dB de ganancia y 2,70° de fase, con la imagen a −32,5 dB. Suma ruido de fase con 0,087 Hz de ancho de línea.",
      "deforman la constelación aunque no haya ruido.",
      `${SDR_CAL} → <code>tono250</code> (<code>iq_ganancia_db</code>, <code>iq_fase_deg</code>, <code>ancho_linea_hz</code>): tono de prueba a 250 kHz.`],
    ["No copia la interferencia de otros usuarios de la banda, la variación entre corridas ni los cambios del montaje, como la distancia o la posición de las antenas.",
      "por eso el banco fluctúa en el borde: a TX −40 dB la BER varió de 3,5 × 10⁻⁴ a 2,5 × 10⁻³ entre corridas, y el emulador da una sola curva.",
      "<code>packages/pluto-emu/src/plutoemu/canal.py</code> (sin modelo de interferencia); el barrido de distancia quedó excluido por esas anomalías."]
  ][paso];
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+
    graph("Ganancia TX [dB]","Eᵦ/N₀ por EVM [dB]",[curva(BARRIDO_S1.qpsk.cal,"Emulador calibrado",colors.sim),curva(BARRIDO_S1.qpsk.banco,"Banco físico",colors.hw)])+
    (paso===4?sdrFotoAnalizador("fuga","Fuga de LO · span 10 kHz · RBW 100 Hz · 914,997\u202f745 MHz"):"")+
    sdrPasoPaquete(...textos)+
    sdrNota("Emulador calibrado el 15/12/2026; valores en <code>packages/pluto-emu/src/plutoemu/perfiles.py</code>.");
}
function sdrCanalReal(paso){
  // Montaje de los barridos: un Pluto+ en 1R1T, antenas TX y RX a 15 cm, analizador a 45 cm. Punto de trabajo: TX −10 dB.
  const tx=-10, ptx=7+tx+0+SDR_FORMA_DB, L=65.17, prx=ptx-L;
  const puntos=[[-30,65.26],[-25,65.08],[-20,64.98],[-15,66.40]];
  const etapas=[["c-montaje","Montaje","15 cm","TX ↔ RX"],["c-banda","Banda","libre","890–940 MHz"],["c-piso","Piso","−96 dBm","analizador"],
    ["c-tono","Tono","−61 dBm","por aire"],["c-perdida","Pérdida","65,17 dB","4 puntos S1"],["c-rx","Entrada RX",sdrDbm(prx),"TX −10 dB"]];
  const textos=[
    ["Un solo Pluto+ transmite y recibe a la vez (modo 1R1T). Las antenas de TX y RX están a 15 cm y la del analizador a 45 cm. La ganancia de RX queda fija en 60 dB.",
      "es el canal que el emulador tiene que copiar: corto, por aire y con el mismo cristal para TX y RX.",
      "montaje de los barridos; foto del banco del 14/12/2026."],
    ["Antes de transmitir barrimos de 890 a 940 MHz: el piso queda cerca de −99 dBm y los otros emisores están lejos de 915 MHz.",
      "confirma que no hay otra señal en la zona donde trabajamos.",
      "foto del analizador Anritsu MS2038C del 14/12/2026, 09:44, span 50 MHz, RBW 300 kHz."],
    ["Junto a 915 MHz, el piso del analizador queda cerca de −96 dBm con RBW de 300 kHz.",
      "es el ruido del canal visto desde afuera. No se compara directo con los dBFS del Pluto+: el analizador mide dBm dentro de su ancho de resolución.",
      "foto del analizador del 14/12/2026, 09:19, span 2 MHz; lectura sobre la grilla de la traza promediada."],
    ["Un tono de prueba del DDS llega al analizador con −61,15 dBm en 915,109 MHz.",
      "muestra que la señal sale por aire. Con RBW 300 kHz el tono y la fuga de LO se funden en un pico; para medir los ppm hace falta RBW de 100 Hz.",
      "foto del analizador del 14/12/2026, 10:24."],
    ["La pérdida entre la salida del TX y la entrada del RX es 65,17 dB: mediana de los 4 puntos del barrido S1 con TX de −30 a −15 dB, con desvío de 0,57 dB.",
      "fija cuánta potencia llega al receptor. Se usan solo puntos con más de 12 dB de relación señal a ruido. La medida incluye la referencia de 7 dBm del transmisor: si esa referencia cambia, la pérdida cambia lo mismo.",
      `${SDR_CAL} → <code>perdida_db.qpsk</code>, captura ${SDR_S1}.`],
    [`En el punto de trabajo, con TX −10 dB, el transmisor entrega ${sdrDbm(ptx)} y al receptor entran ${sdrDbm(prx)}.`,
      "con esa potencia y el piso del receptor sale la Eb/N0 del enlace. El emulador parte de este mismo valor.",
      "<code>src/cda/sdr/radio.py</code> (<code>presupuesto</code>) con la pérdida medida."]
  ][paso];
  const visual=[
    sdrFotoAnalizador("montaje","Banco del 14/12/2026: computadora, Pluto+ y analizador Anritsu MS2038C"),
    sdrFotoAnalizador("banda","Banda de 890 a 940 MHz antes de transmitir · RBW 300 kHz"),
    sdrFotoAnalizador("piso","Piso junto a 915 MHz antes de transmitir · span 2 MHz · RBW 300 kHz"),
    sdrFotoAnalizador("tono","Tono de prueba del DDS por aire · span 10 MHz · RBW 300 kHz"),
    graph("Ganancia TX [dB]","Pérdida medida [dB]",[{...series("Punto del barrido S1",colors.hw,puntos),scatter:true},series("Mediana 65,17 dB",colors.ref,[[-30,L],[-15,L]],true)]),
    graph("Ganancia TX [dB]","Potencia [dBm]",[series("Salida del TX",colors.sim,sample(-55,0,56,g=>7+g+SDR_FORMA_DB)),
      series("Entrada del RX",colors.hw,sample(-55,0,56,g=>7+g+SDR_FORMA_DB-L)),{...series("TX −10 dB",colors.ref,[[tx,prx]]),scatter:true}])
  ][paso];
  return sdrFilaPasos(etapas,paso,"repeat(3,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos);
}
function sdrRealVsEmulado(paso){
  // Barrido S1 por aire (banco, 50 tramas por punto) frente al emulador calibrado (20 tramas por punto).
  const {cal,banco}=BARRIDO_S1.qpsk;
  const serie=(f,log)=>[[cal,"Emulador calibrado",colors.sim],[banco,"Banco físico",colors.hw]].map(([filas,et,c])=>
    series(et,c,filas.map(r=>[r[0],f(r)]).filter(([,y])=>y!==null&&(!log||y>0))));
  const etapas=[["v-det","Detección","codo −45","tramas"],["v-ber","BER","0 en −35","errores"],["v-evm","Eᵦ/N₀ EVM","≈ 18 dB","techo"],
    ["v-pot","Eᵦ/N₀ pot.","1 dB/dB","potencia"],["v-resumen","Resumen","4 puntos","tabla"]];
  const fuente="banco y emulador: "+SDR_S1+" (<code>presentacion/sdr-datos.js</code>).";
  const textos=[
    ["Coinciden: los dos pasan de casi ninguna trama detectada a todas entre −50 y −45 dB.",
      "en el codo el banco detecta menos, 41/50 (82 %) contra 19/20 (95 %) a −45 dB. El emulador usa 20 tramas por punto y el banco 50: en el codo una trama del emulador vale 5 %."],
    ["Coinciden: desde −35 dB ninguno tuvo errores (0 en 51\u202f200 bits en el banco y 0 en 20\u202f480 en el emulador).",
      "a −40 dB el banco dio 3,5 × 10⁻⁴ y el emulador 9,8 × 10⁻⁵ (18 y 2 errores). En el borde el banco cambia entre corridas, de 3,5 × 10⁻⁴ a 2,5 × 10⁻³."],
    ["Coinciden: la Eᵦ/N₀ por EVM sube con la ganancia y se planta cerca de 18 dB; a −10 dB, 17,5 dB en el banco y 18,1 dB en el emulador.",
      "el techo viene del ruido del transmisor, que el emulador copia con una cota. Entre −40 y −30 dB el emulador queda 0,5 a 1,1 dB por encima."],
    ["Coinciden: la Eᵦ/N₀ por potencia sube 1 dB por cada dB de ganancia; a −10 dB, 38,2 dB en el banco y 38,9 dB en el emulador.",
      "solo difieren sin señal: con TX −55 dB o menos el banco marca cerca de 0 dB y el emulador baja hasta −24 dB. Ahí no se detecta ninguna trama, así que no cambia ninguna conclusión."],
    ["El emulador reproduce el codo, el techo de EVM y la pendiente de potencia. Queda un poco optimista en el borde.",
      "sirve para barrer muchas configuraciones rápido y sin antenas. Lo que define una decisión se confirma después en el banco."]
  ][paso];
  const puntos=[-50,-45,-40,-10], de=(filas,g)=>filas.find(r=>r[0]===g), fila=(et,filas,f)=>[et,...puntos.map(g=>f(de(filas,g)))];
  const visual=[
    graph("Ganancia TX [dB]","Detección [%]",serie(r=>100*r[1]/r[2])),
    graph("Ganancia TX [dB]","BER",serie(r=>r[4]?r[3]/r[4]:null,true),{log:true}),
    graph("Ganancia TX [dB]","Eᵦ/N₀ por EVM [dB]",serie(r=>r[5])),
    graph("Ganancia TX [dB]","Eᵦ/N₀ por potencia [dB]",serie(r=>r[6])),
    tabla(["TX",...puntos.map(g=>num(g,0)+" dB")],[
      fila("Detección · emulador",cal,r=>`${r[1]}/${r[2]}`),fila("Detección · banco",banco,r=>`${r[1]}/${r[2]}`),
      fila("BER · emulador",cal,r=>r[4]?yprob(r[3]/r[4]):"—"),fila("BER · banco",banco,r=>r[4]?yprob(r[3]/r[4]):"—"),
      fila("Eᵦ/N₀ EVM · emulador",cal,r=>num(r[5],1)+" dB"),fila("Eᵦ/N₀ EVM · banco",banco,r=>num(r[5],1)+" dB")])
  ][paso];
  return sdrFilaPasos(etapas,paso,"repeat(5,minmax(0,1fr))")+visual+sdrPasoPaquete(textos[0],textos[1].replace(/^/,""),fuente).replace("<strong>Por qué:</strong>",paso<4?"<strong>Difieren:</strong>":"<strong>Para qué sirve:</strong>");
}
function sdrTarjetaS2Emulador(){
  const textos=state.s2view==="ganancia"?
    ["Detección del emulador al bajar la ganancia de TX, con 150 lecturas por punto.",
      "ubica el codo antes de ir al banco: con 1024 bits pasa de 150/150 a −45 dB a 35/150 a −50 dB."]:
    ["Mediana de lecturas que necesitó el emulador para completar el envío, según bloque y búfer.",
      "un búfer más grande junta más tramas por lectura y baja las lecturas. Sirvió para elegir qué combinaciones llevar al banco."];
  return sdrPasoPaquete(...textos)+sdrNota("Barrido S2 en el emulador calibrado: 150 lecturas por punto y tres envíos completos por combinación.");
}
function sdrCeroErrores(){
  const n=state.n;
  return controls(select("n","Bits comparados",[[8192,"8 192"],[51200,"51 200"],[153600,"153 600"]]))+
    graph("Bits comparados","BER observada o ubicación gráfica",[
      series("Un error observado",colors.hw,[[8192,1/8192],[51200,1/51200],[153600,1/153600]],true),
      series("▽ Cero errores en el tamaño seleccionado",colors.ref,[[n,1/n,true]])
    ],{log:true})+campos([["Cociente observado","0 / "+num(n,0)],["Altura del marcador",yprob(1/n)]])+
    sdrNota("El triángulo indica cero errores observados. 1/N se usa para ubicarlo en un eje que empieza por encima de cero.");
}
function sdrRecuperacion(paso){
  const fases=[
    ["Captura 1","Llegan 0, 2 y 3; la copia de 1 falla la verificación"],
    ["Captura 2","Llega 1 válido y vuelve a aparecer 2"],
    ["Mensaje","Los paquetes se ordenan por su identificador; la copia de 2 ya estaba guardada"]
  ];
  return campos([fases[paso]])+enumSDR(Array.from({length:4},(_,i)=>[
    "Paquete "+i,i===1&&paso===0?"CRC fallido":i===2&&paso===1?"Ya guardado":"Válido"
  ]),paso===0?1:paso===1?2:-1)+sdrNota("Ejemplo abreviado. En el retorno del proyecto los lotes usados en el banco tienen ocho tramas.");
}
function sdrConfirmacion(paso){
  const estaciones=paso<3?[["Pluto+ TX","Repite el lote"],["Pluto+ RX",paso===0?"Le faltan copias válidas":"Entrega el lote completo"],
    ["PC de banco",paso===2?"Carga el siguiente lote":"Controla ambos equipos"]]:
    [["Rover","Envía tramas"],["Orbitador","Devuelve confirmación acumulativa"],["Rover","Usa la confirmación para gestionar el avance"]];
  return enumSDR(estaciones,paso%3)+sdrNota(paso<3?"Banco del proyecto: una misma PC controla transmisión y recepción.":"Caso de estudio: Proximity-1 contempla confirmaciones en el servicio confiable.");
}
function sdrReloj(paso){
  const sps=8, span=6, bitsI=[1,-1,1,1,-1,-1,1];
  const h=Array.from({length:49},(_,i)=>sdrPulso(i/sps-span/2,span));
  const g=Array.from({length:97},(_,i)=>h.reduce((s,v,k)=>s+v*(h[i-k]??0),0));
  const y=Array.from({length:97+(bitsI.length-1)*sps},(_,i)=>bitsI.reduce((s,v,k)=>s+v*(g[i-k*sps]??0),0)/g[48]);
  const puntos=bitsI.map((_,k)=>[48+k*sps,y[48+k*sps]]);
  const n=puntos[paso][0], grafica=graph("Muestra luego del filtro acoplado","Componente I relativa",[
    series("Salida a 8 muestras por símbolo",colors.ref,y.map((v,i)=>[i,v])),
    {...series("Instantes de decisión",colors.sim,puntos),scatter:true}
  ]);
  chart.active=n;
  return campos([["Primera decisión del ejemplo","n = 48"],["Separación",sps+" muestras"],["Símbolo en lectura",paso],["I en la muestra "+n,num(y[n],3)]])+grafica+
    sdrNota("Ejemplo causal con dos RRC y comienzo conocido. En el SDR el LTF ubica el comienzo dentro del búfer antes de fijar estos instantes.");
}
function sdrDecision(paso){
  const bit=paso%2, man=isMan();
  if(man){
    const m=bit?[.81,-.7]:[-.74,.91];
    return graph("Mitades del bit","Salida relativa",[series("Observación",colors.sim,[[0,m[0]],[.5,m[0]],[.5,m[1]],[1,m[1]]]),
      series("Plantilla del 1",colors.ref,[[0,1],[.5,1],[.5,-1],[1,-1]],true)])+
      campos([["Primera − segunda",num(m[0]-m[1])],["Bit decidido",bit]]);
  }
  const refs=[[.707,.707],[-.707,.707],[-.707,-.707],[.707,-.707]], ref=refs[paso%4];
  const p=[ref[0]+.23*sdrDato(paso,1),ref[1]+.23*sdrDato(paso,2)];
  return graph("I","Q",[{...series("Puntos Gray",colors.ref,refs),scatter:true},series("Error desde la referencia",colors.hw,[ref,p])],{iq:true})+
    campos([["Observación",sdrComplejo(p)],["Bits decididos",`${p[1]<0?1:0}${p[0]<0?1:0}`],["Distancia",num(Math.hypot(p[0]-ref[0],p[1]-ref[1]),3)]]);
}

// ======================= Ida Manchester (escenario texto) =======================
// Parámetros de ParametrosManchester (src/cda/sdr/parametros.py): 32 kbit/s, L = 40 muestras por mitad,
// fs = 2,56 MS/s, β = 60°, RRC β 0,35 span 6 mitades, FI 200 kHz, ventana de portadora 128 bits.
// El receptor sigue ReceptorManchester.recibir_todas (src/cda/sdr/manchester.py) paso a paso.
const MAN={rb:32000,L:40,fs:2560000,beta:Math.PI/3,fif:200000,nw:128*80,busqueda:150000,umbral:.5,mb:80};
const sdrBitsHex=hex=>Array.from(hex).flatMap(c=>sdrUint(parseInt(c,16),4));
const MAN_IDLE=sdrBitsHex("352EF853352EF853"), MAN_ASM=sdrBitsHex("FAF320"), MAN_PRE=[...MAN_IDLE,...MAN_ASM];
const sdrMitades=bits=>bits.flatMap(b=>b?[1,-1]:[-1,1]);   // src/cda/modulacion/mapeo.py, codificar_manchester
// Pulso de mitad: RRC de suma unitaria (filtro_bordes) por L: 6·40 + 1 = 241 coeficientes.
const MAN_PULSO=(()=>{const h=Array.from({length:241},(_,k)=>sdrPulso(k/40-3,6)),s=h.reduce((a,b)=>a+b,0);return h.map(v=>40*v/s);})();
const MAN_FORMA_DB=-2.481;   // 10·log de la potencia media de la trama Manchester con pico 1 (factores_forma, src/cda/sdr/radio.py)
const MAN_FUENTE="<code>src/cda/sdr/manchester.py</code>";
const sdrEjes=(x0,x1,y0,y1)=>series("","transparent",[[x0,y0],[x1,y1]]);
const sdrHasta=(datos,u)=>datos.slice(0,Math.max(1,Math.ceil(u*datos.length)));
const sdrCuadros=(n,c)=>Array(n).fill(c);
const sdrFrec=v=>Math.abs(v)<1000?(v<0?"−":"")+num(Math.abs(v),1)+" Hz":(v<0?"−":"+")+num(Math.abs(v)/1000,2)+" kHz";
const sdrSigno=(v,d=2)=>(v<0?"−":"+")+num(Math.abs(v),d);
function sdrFFT(re,im,inversa=false){
  const n=re.length;
  for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t;}}
  for(let len=2;len<=n;len<<=1){
    const a=(inversa?2:-2)*Math.PI/len, h=len>>1;
    for(let k=0;k<h;k++){
      const wr=Math.cos(a*k), wi=Math.sin(a*k);
      for(let i=k;i<n;i+=len){const b=i+h, tr=re[b]*wr-im[b]*wi, ti=re[b]*wi+im[b]*wr;re[b]=re[i]-tr;im[b]=im[i]-ti;re[i]+=tr;im[i]+=ti;}
    }
  }
  if(inversa)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}
function sdrConv(a,b){   // convolución completa de dos señales reales, como np.convolve
  const m=a.length+b.length-1;let n=1;while(n<m)n<<=1;
  const ar=new Float64Array(n),ai=new Float64Array(n),br=new Float64Array(n),bi=new Float64Array(n);
  ar.set(a);br.set(b);sdrFFT(ar,ai);sdrFFT(br,bi);
  for(let i=0;i<n;i++){const t=ar[i]*br[i]-ai[i]*bi[i];ai[i]=ar[i]*bi[i]+ai[i]*br[i];ar[i]=t;}
  sdrFFT(ar,ai,true);return Array.from(ar.subarray(0,m));
}
function sdrGauss(semilla){
  let s=semilla>>>0;
  const u=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
  return ()=>Math.sqrt(-2*Math.log(u()+1e-300))*Math.cos(2*Math.PI*u());
}
// Captura sintética armada como la del banco: cola de la trama anterior, idle + ASM y carga, Manchester con el
// pulso de mitad (convolución circular), s = cos β + j sin β·x, pico 1; llega en la FI de 200 kHz con CFO, fase y ruido.
const MAN_PREVIOS=120, MAN_CARGA=192;
let sdrCapturaManCache;
function sdrCapturaMan(){
  const cfo=sdrControles.cfoMan, eb=sdrControles.ebn0Man, key=cfo+"/"+eb;
  if(sdrCapturaManCache?.key===key)return sdrCapturaManCache;
  const {L,fs,beta,fif,nw,mb}=MAN, cb=Math.cos(beta), sb=Math.sin(beta);
  const previos=Array.from({length:MAN_PREVIOS},(_,i)=>sdrDato(i,21)>0?1:0), carga=Array.from({length:MAN_CARGA},(_,i)=>sdrDato(i,23)>0?1:0);
  const bits=[...previos,...MAN_PRE,...carga,...MAN_IDLE.slice(0,8)], mit=sdrMitades(bits), N=mit.length*L;   // al final, el comienzo de la trama siguiente
  const u=new Float64Array(N);mit.forEach((v,j)=>{u[j*L]=v;});
  const lin=sdrConv(u,MAN_PULSO), x=Array.from({length:N},(_,n)=>lin[n]+(n+N<lin.length?lin[n+N]:0));
  let pico=cb;for(const v of x)pico=Math.max(pico,sb*Math.abs(v));
  const s=x.map(v=>[cb/pico,sb*v/pico]);
  const ps=s.reduce((a,[i,q])=>a+i*i+q*q,0)/N, sigma=eb>60?0:Math.sqrt(ps*mb/10**(eb/10)/2);
  const g=sdrGauss(7), fase0=25*Math.PI/180;
  const r=s.map((p,n)=>{const [a,b]=sdrRotar(p,2*Math.PI*(fif+cfo)*n/fs+fase0);return [a+sigma*g(),b+sigma*g()];});
  // 1. Quitar la media y bajar la FI.
  const media=[0,0];r.forEach(([a,b])=>{media[0]+=a/N;media[1]+=b/N;});
  const r1=r.map(([a,b],n)=>sdrRotar([a-media[0],b-media[1]],-2*Math.PI*fif*n/fs));
  // 2. Línea de la portadora: FFT con ventana de Hann y relleno ×4, pico dentro de ±150 kHz y parábola.
  let nfft=1;while(nfft<4*N)nfft<<=1;
  const re=new Float64Array(nfft),im=new Float64Array(nfft);
  r1.forEach(([a,b],n)=>{const w=.5-.5*Math.cos(2*Math.PI*n/(N-1));re[n]=a*w;im[n]=b*w;});
  sdrFFT(re,im);
  const mag=k=>{const i=(k+nfft)%nfft;return Math.hypot(re[i],im[i]);}, kmax=Math.floor(MAN.busqueda*nfft/fs);
  let kp=-kmax;for(let k=-kmax;k<=kmax;k++)if(mag(k)>mag(kp))kp=k;
  const a0=mag(kp-1),b0=mag(kp),c0=mag(kp+1),den=a0-2*b0+c0, f1=(kp+(den?.5*(a0-c0)/den:0))*fs/nfft;
  const espectro=[];for(let k=-kmax;k<=kmax;k+=19)espectro.push([k*fs/nfft/1000,20*Math.log10(mag(k)/b0+1e-9)]);
  const r2=r1.map((p,n)=>sdrRotar(p,-2*Math.PI*f1*n/fs));
  // 3. Portadora: media móvil centrada de 128 bits; residuo fino y amplitud.
  const sr=new Float64Array(N+1),si=new Float64Array(N+1);r2.forEach(([a,b],n)=>{sr[n+1]=sr[n]+a;si[n+1]=si[n]+b;});
  const c=r2.map((_,n)=>{const lo=Math.min(N,Math.max(0,n-nw/2)),hi=Math.min(N,Math.max(0,n-nw/2+nw));return [(sr[hi]-sr[lo])/nw,(si[hi]-si[lo])/nw];});
  let vr=0,vi=0;for(let n=0;n+mb<N;n++){vr+=realComplejo(c[n],c[n+mb]);vi+=imagComplejo(c[n],c[n+mb]);}
  const f2=Math.atan2(vi,vr)*fs/(2*Math.PI*mb);
  const absc=c.map(p=>Math.hypot(p[0],p[1])), orden=(N>3*nw?absc.slice(nw,N-nw):absc.slice()).sort((a,b)=>a-b);
  const ac=orden.length%2?orden[(orden.length-1)/2]:(orden[orden.length/2-1]+orden[orden.length/2])/2;
  const z=r2.map((p,n)=>{const m=absc[n]+1e-12;return [realComplejo(c[n],p)/m,imagComplejo(c[n],p)/m];});
  const q=z.map(p=>p[1]), rev=v=>v.slice().reverse();
  // 4. Filtro de media celda y correlación con idle + ASM, en la banda de datos.
  const qf=sdrConv(q,rev(MAN_PULSO));
  const uPre=new Float64Array(MAN_PRE.length*2*L);sdrMitades(MAN_PRE).forEach((v,j)=>{uPre[j*L]=v;});
  const pf=sdrConv(sdrConv(uPre,MAN_PULSO),rev(MAN_PULSO)), m=pf.length, normPf=Math.sqrt(pf.reduce((a,v)=>a+v*v,0));
  const corr=sdrConv(qf,rev(pf)), e=new Float64Array(qf.length+1);qf.forEach((v,i)=>{e[i+1]=e[i]+v*v;});
  const rho=Array.from({length:qf.length-m+1},(_,k)=>corr[k+m-1]/(normPf*Math.sqrt(Math.max(0,e[k+m]-e[k]))+1e-12));
  const cand=[];rho.forEach((v,i)=>{if(v>MAN.umbral)cand.push(i);});
  const grupo=cand.filter(i=>i<cand[0]+(88+2048)*mb/2), k=cand.length?grupo.reduce((a,b)=>rho[b]>rho[a]?b:a):null;
  // 5. Filtro acoplado al pulso de bit y valores blandos (lo usa Decisión y métricas).
  const pb=[...MAN_PULSO,...Array(L).fill(0)].map((v,i)=>v-(i>=L?MAN_PULSO[i-L]:0)), D=pb.length-1;
  const y=sdrConv(q,rev(pb)), ep=pb.reduce((a,v)=>a+v*v,0), escala=ac*Math.tan(beta)*ep;
  const idx=k===null?[]:carga.map((_,i)=>k+(88+i)*mb+D).filter(n=>n<=y.length-1-mb);
  const blandos=idx.map(n=>y[n]/escala), decididos=blandos.map(v=>v>0?1:0);
  const errores=decididos.filter((b,i)=>b!==carga[i]).length;
  const evm=blandos.length?Math.sqrt(blandos.reduce((a,v)=>a+(v-Math.sign(v))**2,0)/blandos.length):NaN;
  const snr=-20*Math.log10(Math.max(evm,1e-9)), ebn0=snr-10*Math.log10(2)-10*Math.log10(sb*sb);
  const ephalf=MAN_PULSO.reduce((a,v)=>a+v*v,0), gN=cb/ac;
  const centro=j=>j*L+120;   // centro de la mitad j: el pulso de 241 coeficientes tiene su pico en el 120
  return sdrCapturaManCache={key,cfo,eb,N,bits,mit,carga,r,r1,r2,c,z,q,qf,y,rho,k,f1,f2,ac,gN,ephalf,ep,escala,idx,blandos,decididos,
    errores,evm,snr,ebn0,espectro,fase:Math.atan2(c[N>>1][1],c[N>>1][0]),centro,D,sigma,kEsperado:MAN_PREVIOS*2*L,nCand:cand.length};
}
const SDR_CUADROS_MAN=[70,56,80,64,50,60,90,60];
const SDR_ETAPA_LEER_MAN=["x-buf","Leer","2¹⁹","búfer RX"];
// Primer paso del receptor: una lectura de 2¹⁹ muestras que arranca en cualquier punto de la repetición.
function sdrLeerBuferMan(f,resto){
  const u=f/(SDR_CUADROS_MAN[0]-1);
  const visual=(()=>{
    const T=170880, B=524288, off=Math.round(u*T), tramas=[];
      for(let a=-off;a<B;a+=T)tramas.push([a,a+T]);
      return `<div class="sdr-lectura">${tramas.map(([a,b])=>{const l=Math.max(0,a),r=Math.min(B,b),entera=a>=0&&b<=B;
        return `<span class="${entera?"entera":"cortada"}" style="left:${100*l/B}%;width:${100*(r-l)/B}%">${entera?"entera":""}</span>`;}).join("")}</div>
        <div class="sdr-lectura-eje"><span>0</span><span>2¹⁹ = 524 288 muestras · 204,8 ms</span></div>`+
        sdrNota(`Con el comienzo de la lectura en esta posición entran ${tramas.filter(([a,b])=>a>=0&&b<=B).length} tramas enteras.`);
  })();
  const textos=["El receptor lee bloques de 2¹⁹ = 524 288 muestras (204,8 ms): siempre entran al menos dos tramas enteras.",
      "el TX repite la trama sin pausa y la lectura empieza en cualquier punto. Con 2¹⁸ (102,4 ms) cabe 1,5 trama y a veces ninguna entera: solo 27 de 50 detectadas.",
      "<code>src/cda/sdr/pluto.py</code> (<code>crear_par</code>: búfer ≥ 2 tramas)."];
  return sdrFilaPasos([SDR_ETAPA_LEER_MAN,...resto],0,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota("La duración de la trama (170 880 muestras) sale de Forma de onda. Sigue: bajar la FI y buscar la portadora.");
}
function sdrSincronizacionMan(pasoTotal,f=0){
  const C=sdrCapturaMan(), {L,mb,fs,beta}=MAN, cb=Math.cos(beta), sb=Math.sin(beta);
  const paso=pasoTotal-1;
  const fin=SDR_CUADROS_MAN[pasoTotal]-1, u=f/fin, g=Math.min(1,u*1.25);
  const n0=(MAN_PREVIOS+88)*mb;   // primer bit de carga, en muestras de la captura
  const etapas=[["x-fi","Bajar FI","−200 kHz","mezcla"],["x-pico","Buscar",sdrFrec(C.f1),"pico FFT"],["x-port","Corregir",sdrFrec(-C.f1),"frecuencia"],
    ["x-orient","Orientar",sdrGrados(C.fase),"I ← portadora"],["x-filtro","Filtrar","241 coef.","media celda"],
    ["x-rho","¿Hay trama?",C.k===null?"no hay":`ρ = ${num(C.rho[C.k],2)}`,"umbral 0,5"],["x-alinear","Alinear",C.k===null?"—":`k = ${sdrMiles(C.k)}`,"inicio"]];
  if(paso<0)return sdrLeerBuferMan(f,etapas);
  const textos=[
    ["El receptor resta la media de la captura y la multiplica por e<sup>−j2π·200 kHz·n/fs</sup>: la portadora residual, que llega en la FI de 200 kHz, baja a 0 Hz más el corrimiento del oscilador. La curva muestra I antes y después en tres bits de la carga.",
      "el RX se sintoniza 200 kHz por debajo del TX (914,8 MHz). Si la residual cayera en 0 Hz, la resta de la media y el seguimiento de continua del AD936x la borrarían, y con ella la referencia de fase. En la FI llega intacta y se baja en digital.",
      `${MAN_FUENTE}, <code>ReceptorManchester.recibir_todas</code> (paso 1); <code>f_if = 200e3</code> en <code>src/cda/sdr/parametros.py</code>; <code>rx_lo</code> a 914,8 MHz.`],
    [`Calcula la FFT de la captura (ventana de Hann, relleno ×4: ${sdrMiles(4*C.N)} → 131 072 puntos) y toma el pico dentro de ±150 kHz, afinado con una parábola: f₁ = ${sdrFrec(C.f1)} para ${sdrFrec(C.cfo)} del ejemplo.`,
      "la residual es una sola línea y los datos Manchester no tienen energía en el centro (Forma de onda): el pico más alto es la portadora. Schmidl-Cox no sirve acá: la portadora es periódica y daría una meseta en todo el búfer. ±150 kHz es el rango de <code>src/cda/sdr/parametros.py</code>, pensado para ±25 ppm a 2,44 GHz; a 915 MHz equivale a ±164 ppm, de sobra.",
      `${MAN_FUENTE}, <code>estimar_portadora</code>; <code>busqueda_cfo = 150e3</code> en <code>src/cda/sdr/parametros.py</code>.`],
    [`Gira la captura −f₁ y promedia 128 bits (10 240 muestras) alrededor de cada muestra: ese promedio c[n] es la portadora estimada. El giro de c entre bits da el residuo fino, ${sdrFrec(C.f2)}; el receptor lo informa, y la fase la sigue el promedio.`,
      "cada bit Manchester tiene una mitad positiva y otra negativa, así que los datos promedian cero y queda la portadora. Más bits promedian más ruido, pero siguen peor las variaciones lentas de fase: con 128 bits la pérdida medida fue 0,17 dB (32 bits: 0,26; 256: 0,15).",
      `${MAN_FUENTE}, paso 3 (<code>_media_movil_centrada</code>, <code>ventana_portadora_bits = 128</code>).`],
    [`Multiplica cada muestra por c*/|c|: la portadora queda sobre I y los datos sobre Q. La fase corregida en este ejemplo es ${sdrGrados(C.fase)}. Desde acá el receptor usa solo Q.`,
      "la referencia de fase es la propia portadora, que no está modulada: la fase queda fijada sin ambigüedad y no hace falta lazo de Costas ni símbolos de entrenamiento. Q = sin β·x(t) lleva las mitades.",
      `${MAN_FUENTE}, paso 3 (<code>z = r·conj(c)/|c|</code>, <code>q = z.imag</code>).`],
    ["Pasa Q por el mismo pulso de media celda del TX (Forma de onda). Detrás queda Q filtrada; los puntos marcan el centro de cada mitad.",
      "es el filtro acoplado a una mitad: conserva la banda de los datos, ±(1 + 0,35)·64 kHz / 2 ≈ ±43 kHz de los 2,56 MHz muestreados, y saca el resto del ruido. A banda completa, con Eᵦ/N₀ = 5 dB, la correlación del paso siguiente quedaba en 0,36 y no se detectaba ninguna trama.",
      `${MAN_FUENTE}, paso 4 (<code>qf</code>) y <code>filtro_bordes</code>.`],
    [C.k===null?"La correlación con idle + ASM no supera 0,5: no se detecta trama.":
      `Desliza la plantilla de idle + ASM (88 bits, filtrada igual) sobre Q filtrada y calcula la correlación normalizada ρ(k). Supera 0,5 en ${sdrMiles(C.nCand)} posiciones; el máximo, ρ = ${num(C.rho[C.k],3)}, está en k = ${sdrMiles(C.k)}.`,
      "88 bits conocidos dan un pico angosto y lóbulos bajos. Con solo los 24 bits del ASM, los lóbulos contra datos al azar rondaban 0,2 y daban falsas alarmas. ρ no depende del nivel de la señal: el umbral 0,5 sirve con cualquier ganancia. Medido: 0 falsas alarmas en 200 búferes sin señal.",
      `${MAN_FUENTE}, paso 4 (<code>rho</code>, <code>umbral = 0.5</code>); idle 0x352EF853 × 2 y ASM 0xFAF320 en <code>src/cda/sdr/parametros.py</code>.`],
    [C.k===null?"Sin trama no hay inicio que alinear.":
      `El máximo marca el comienzo de la trama: el primer bit de datos está 88 bits después, en k + 88 × 80 = ${sdrMiles(C.k+88*mb)}. Desde ahí cada bit ocupa 80 muestras, 40 por mitad.`,
      "el receptor no sigue el reloj de bit: lee en la grilla nominal desde k. Le alcanza porque en el banco, a 915 MHz, el TX y el RX son la misma placa (1R1T): sus relojes de muestreo salen del mismo cristal y no se corren entre sí. El error propio de ese cristal, −2,46 ppm medido con el analizador, lo comparten los dos. Aun entre dos placas con esa diferencia, una trama de 170 880 muestras se correría 0,42 muestras, poco frente a las 40 de cada mitad (cuenta: 170 880 × 2,46·10⁻⁶).",
      `${MAN_FUENTE}, paso 5 (<code>idx = k + (88 + i)·80 + D</code>); <code>muestras_bit = 80</code>.`]
  ][paso];
  const ventana=(a,b,paso_=1)=>{const v=[];for(let n=a;n<=b;n+=paso_)v.push(n);return v;};
  let visual;
  if(paso===0){
    const a=n0+2*mb, b=a+3*mb, ns=ventana(a,b), corte=Math.round(a+u*(b-a)), lim=1.25;
    visual=graph("Muestra de la captura","Amplitud relativa",[series("Recibida · I, en la FI",colors.hw,ns.map(n=>[n,C.r[n][0]*C.gN])),
      series("Después de bajar la FI · I",colors.sim,ns.filter(n=>n<=corte).map(n=>[n,C.r1[n][0]*C.gN])),
      series("Después de bajar la FI · Q",colors.ref,ns.filter(n=>n<=corte).map(n=>[n,C.r1[n][1]*C.gN])),sdrEjes(a,b,-lim,lim)]);
    chart.active=corte;
  }else if(paso===1){
    const hasta=-150+300*u, puntos=C.espectro.filter(([fk])=>fk<=hasta);
    visual=graph("Frecuencia después de bajar la FI [kHz]","|X(f)| respecto del pico [dB]",[series("Espectro de la captura",colors.sim,puntos),sdrEjes(-150,150,-80,0)]);
    chart.active=f>=fin?C.f1/1000:hasta;
  }else if(paso===2){
    const t=f*8, giro=2*Math.PI*C.f1*t/fs, a=.5;
    visual=graph("I","Q",[series("Portadora antes de corregir",colors.hw,[[0,0],sdrRotar([a,0],C.fase+giro)]),
      series("Portadora estimada c, ya corregida",colors.sim,[[0,0],sdrRotar([a,0],C.fase)])],{iq:true});
    const fases=ventana(0,C.N-1,64).map(n=>[n,Math.atan2(C.c[n][1],C.c[n][0])*180/Math.PI]);
    visual+=graph("Muestra de la captura","Fase de c [°]",[series("Fase de la portadora estimada",colors.sim,sdrHasta(fases,u)),sdrEjes(0,C.N,-180,180)]);
  }else if(paso===3){
    const t=n0+5*mb+40*(C.carga[5]?0:1)+120, ang=-g*Math.atan2(C.c[t][1],C.c[t][0]);
    visual=graph("I","Q",[series("Portadora c",colors.sim,[[0,0],sdrRotar(C.c[t],ang).map(v=>v*C.gN)]),
      series("Muestra: centro de una mitad",colors.hw,[[0,0],sdrRotar(C.r2[t],ang).map(v=>v*C.gN)]),
      {...series("Ideal: cos β ± j sin β",colors.ref,[[cb,sb],[cb,-sb]]),scatter:true}],{iq:true});
  }else if(paso===4){
    const a=n0, b=a+6*mb, ns=ventana(a,b,2), corte=Math.round(a+u*(b-a));
    const centros=ventana(0,11).map(j=>a+40*j+120).filter(n=>n<=Math.min(b,corte));
    visual=graph("Muestra de la captura","Q relativa",[series("Q orientada",colors.hw,ns.map(n=>[n,C.q[n]*C.gN])),
      series("Q después del filtro",colors.sim,ns.filter(n=>n<=corte).map(n=>[n,C.qf[n+120]*C.gN/C.ephalf])),
      {...series("Centro de cada mitad",colors.ref,centros.map(n=>[n,C.qf[n+120]*C.gN/C.ephalf])),scatter:true},sdrEjes(a,b,-1.6,1.6)]);
    chart.active=corte;
  }else if(paso===5){
    const paso_=24, d=Math.round(u*(C.rho.length-1)), largo=88*mb+480;
    visual=graph("Muestra de la captura","Q filtrada",[series("Q después del filtro",colors.sim,ventana(0,C.qf.length-1,paso_).map(n=>[n,C.qf[n]*C.gN/C.ephalf]))]);
    chart.ventanas=[[d,d+largo,"#ffb77933"]];
    const curva=ventana(0,d,paso_).map(n=>[n,C.rho[n]]);
    visual+=graph("Posición de la plantilla k","ρ(k)",[series("Correlación con idle + ASM",colors.sim,curva),series("Umbral 0,5",colors.ref,[[0,.5],[C.rho.length,.5]],true),sdrEjes(0,C.rho.length,-.6,1)]);
    chart.active=f>=fin&&C.k!==null?C.k:d;
  }else{
    const base=C.k??C.kEsperado, x=n=>(n-240-base)/mb, a=base+240-4*mb, b=base+240+96*mb;
    const datos=ventana(a,Math.min(b,C.qf.length-1),8).map(n=>[x(n),C.qf[n]*C.gN/C.ephalf]);
    visual=graph("Bits desde el comienzo k","Q filtrada",[series("Q después del filtro",colors.sim,datos),sdrEjes(-4,96,-1.6,1.6)]);
    chart.ventanas=[[0,Math.min(64,u*200),"#8fb4ff33"],...(u>.32?[[64,Math.min(88,64+(u-.32)*200),"#c7a6ff44"]]:[]),...(u>.45?[[88,Math.min(96,88+(u-.45)*40),"#ffb77944"]]:[])];
    chart.active=u>.45?88:u>.32?64:0;
  }
  // Puntos en el centro de cada mitad, tal como quedan después de este paso. Cada mitad se dibuja pasada por el
  // filtro de media celda en I y en Q (en I, normalizado por la suma del pulso; en Q, por su energía): sin filtrar,
  // el ruido de 2,56 MHz y la ISI propia del RRC las taparían. Después se le aplica el giro que la señal todavía
  // tiene en este paso: r1 = z·e^{j(θc + 2π f₁ n/fs)}.
  C.ifil??=sdrConv(C.z.map(p=>p[0]),MAN_PULSO.slice().reverse());
  const pre=2*(MAN_PREVIOS+88), js=paso<6?ventana(2*MAN_PREVIOS,pre+63):ventana(pre,pre+191);
  const puntos=js.map(j=>{const t=C.centro(j), base=[C.ifil[t+120]/40*C.gN,C.qf[t+120]/C.ephalf*C.gN];
    const tc=Math.atan2(C.c[t][1],C.c[t][0]), t1=2*Math.PI*C.f1*t/fs;
    if(paso<2)return sdrRotar(base,tc+t1);
    if(paso===2)return sdrRotar(base,tc+(1-g)*t1);
    if(paso===3)return sdrRotar(base,(1-g)*tc);
    return base;
  });
  const dentro=puntos.filter(([a,b])=>Math.abs(a)<=1.2&&Math.abs(b)<=1.2);
  const estado=[
    Math.abs(C.cfo)<1000?"Con el corrimiento del banco la portadora casi no gira: los puntos forman dos nubes, rotadas por la fase.":"El corrimiento de frecuencia hace girar la fase de mitad en mitad: los puntos forman un anillo.",
    "Buscar la portadora no toca la señal: los puntos siguen igual.",
    "Al girar la captura −f₁, los puntos dejan de girar: quedan dos nubes, rotadas por la fase de la portadora.",
    "Con la portadora sobre I, las dos nubes quedan una arriba de la otra: I ≈ cos β para todas y Q ≈ ± sin β según la mitad.",
    "El receptor filtra ahora Q con el pulso de media celda. Las nubes no cambian: ya se dibujaban con ese filtro.",
    "Detectar la trama no cambia la señal: solo dice dónde empieza.",
    "Con el inicio conocido, el receptor toma solo las mitades de la carga: las del preámbulo ya cumplieron su función."][paso];
  const fuera=puntos.length-dentro.length;
  const constelacion=`<p class="sdr-subtitulo">Mitades en el plano I/Q, después de este paso</p>`+
    graph("I","Q",[{...series(paso===6?"Mitades de la carga":"Mitades de idle, ASM y carga",colors.sim,dentro),scatter:true},{...series("Ideal: cos β ± j sin β",colors.ref,[[cb,sb],[cb,-sb]]),scatter:true}],{iq:true})+
    sdrNota(estado+(fuera?` ${fuera} de ${puntos.length} puntos ${fuera===1?"cae":"caen"} fuera de la escala por el ruido.`:"")+
      ` Cada punto es una mitad pasada por el filtro de media celda en I y en Q (el receptor solo filtra Q, en el paso Filtrar): sin filtrar, el ruido de los 2,56 MHz las taparía. ${paso<6?"Se muestran las 176 mitades de idle + ASM y las 64 de los primeros 32 bits de carga, leídas en los centros verdaderos; el receptor los conoce recién al alinear.":"Se muestran las 192 mitades de los primeros 96 bits de carga."}`);
  let ejemplo="";
  if(paso===6&&C.k!==null){
    const i=C.carga.findIndex((b,j)=>j>=4&&b===1), p0=C.k+(88+i)*mb, t1=p0+120, t2=p0+160;
    const ent=C.r[t1].map(v=>v*C.gN), ent2=C.r[t2].map(v=>v*C.gN);
    // Un vector por etapa y por mitad (lleno: primera; punteado: segunda), dentro de la escala de ±1,2.
    let recortado=false;
    const caber=v=>{const m=Math.max(Math.abs(v[0]),Math.abs(v[1]));if(m<=1.15)return v;recortado=true;return v.map(w=>w*1.15/m);};
    const filtrado=t=>[C.ifil[t+120]/40*C.gN,C.qf[t+120]/C.ephalf*C.gN];
    const vec=(et,color,a,b)=>[series(et,color,[[0,0],caber(a)]),series("",color,[[0,0],caber(b)],true)];
    const vectores=[...vec("Entrada (en la FI)",colors.hw,ent,ent2),...vec("Orientada: z",colors.ref,C.z[t1].map(v=>v*C.gN),C.z[t2].map(v=>v*C.gN)),
      ...vec("Después del filtro",colors.sim,filtrado(t1),filtrado(t2)),
      {...series("Ideal: cos β ± j sin β",colors.modelo,[[cb,sb*(C.carga[i]?1:-1)],[cb,sb*(C.carga[i]?-1:1)]]),scatter:true}];
    ejemplo=`<p class="sdr-subtitulo">Un bit de la carga, de punta a punta (bit ${i}, enviado ${C.carga[i]})</p>`+
      graph("I","Q",vectores,{iq:true})+
      sdrNota(`Trazo lleno: primera mitad; punteado: segunda.${recortado?" Los vectores que exceden la escala se acortaron hasta el borde, con su dirección: los valores están en la tabla.":""}`)+
      tabla(["Etapa","Primera mitad","Segunda mitad"],[
        ["Enviado",sdrSigno(sb*(C.carga[i]?1:-1),3),sdrSigno(sb*(C.carga[i]?-1:1),3)],
        ["Entrada (I + jQ)",sdrComplejo(ent),sdrComplejo(ent2)],
        ["Q orientada",sdrSigno(C.q[t1]*C.gN,3),sdrSigno(C.q[t2]*C.gN,3)],
        ["Después del filtro",sdrSigno(C.qf[t1+120]*C.gN/C.ephalf,3),sdrSigno(C.qf[t2+120]*C.gN/C.ephalf,3)]])+
      sdrNota(`Valores relativos a la portadora (cos β = 0,5 en I). A la entrada el bit está girado por la FI y la fase y tapado por el ruido de 2,56 MHz de banda. Al orientar, la mitad positiva y la negativa quedan en Q; el filtro les saca el ruido fuera de banda. El detector (Decisión y métricas) resta las dos mitades: blando ${sdrSigno(C.blandos[i],2)} → bit ${C.decididos[i]}.`);
  }
  return sdrFilaPasos([SDR_ETAPA_LEER_MAN,...etapas],pasoTotal,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+constelacion+ejemplo+
    sdrNota(`Captura sintética armada como la del banco: ${MAN_PREVIOS} bits de la trama anterior, idle + ASM y ${MAN_CARGA} bits de carga (la trama real lleva 2048), ${sdrMiles(C.N)} muestras a 2,56 MS/s. El CFO y la Eᵦ/N₀ se eligen arriba; en el banco el CFO medido fue 0,17 Hz y la Eᵦ/N₀ por EVM, unos 35 dB.`);
}

// ---- Fuente, paquete y trama de la ida (escenario texto) ----
const MAN_TEXTO=TEXTOS_RECUPERADOS.textoBanco;   // texto_original.txt del ensayo 20261214_214850_texto_hw (225 bytes)
const MAN_REC="<code>presentacion/registros/recuperado/20261214_214850_texto_hw/resumen.json</code>";
const sdrBitsTexto=t=>Array.from(t).flatMap(c=>sdrUint(c.charCodeAt(0),8));
const sdrEsc=t=>t.replace(/&/g,"&amp;").replace(/</g,"&lt;");
const sdrOndaBits=(bits,u,y=0)=>sdrHasta(bits.flatMap((b,i)=>[[i,b+y],[i+1,b+y]]),u);
const SDR_CUADROS_TEXTO=[40,48,48,56];
function sdrTextoMan(paso,f=0){
  const u=f/(SDR_CUADROS_TEXTO[paso]-1), lineas=MAN_TEXTO.split("\n").filter(Boolean), plano=sdrBitsTexto(MAN_TEXTO), pn=sdrPN(plano.length);
  const canal=plano.map((b,i)=>b^pn[i]), n=16, c0=MAN_TEXTO[0], c1=MAN_TEXTO[1];
  const etapas=[["x-leer","Leer","225 bytes","10 líneas"],["x-ascii","Codificar",`«${c0}» = 0x${c0.charCodeAt(0).toString(16).toUpperCase()}`,"ASCII 8 bits"],
    ["x-serie","Serializar","1800 bits","MSB primero"],["x-pn","Aleatorizar","XOR","fuente · archivo"]];
  const textos=[
    [`Leemos el parche de navegación: ${lineas.length} líneas <code>CLAVE=VALOR</code> terminadas en LF, ${MAN_TEXTO.length} bytes.`,
      "es el archivo del Lab 1 para la ida. La fuente valida el formato antes de transmitir: un byte fuera de ASCII o una línea sin LF frena el envío.",
      "<code>src/cda/fuente/texto.py</code> (<code>analizar_configuracion</code>); archivo en "+MAN_REC.replace("resumen.json","texto_original.txt")+"."],
    [`Cada carácter es un byte ASCII: «${c0}» = 0x${c0.charCodeAt(0).toString(16).toUpperCase()} = ${sdrUint(c0.charCodeAt(0),8).join("")}, «${c1}» = 0x${c1.charCodeAt(0).toString(16).toUpperCase()} = ${sdrUint(c1.charCodeAt(0),8).join("")}.`,
      "el texto ya es ASCII de 7 bits: no hay compresión ni cuantización, como en el Lab 1. Se envían los 8 bits del byte, con el primero siempre en 0.",
      "<code>src/cda/fuente/texto.py</code> (<code>Configuracion.bits</code>)."],
    [`Los bytes se ponen en fila con el bit más significativo primero: 225 × 8 = 1800 bits.`,
      "el orden lo fija <code>np.unpackbits(..., bitorder=\"big\")</code> en los dos extremos: el receptor arma los bytes con el mismo orden.",
      "<code>src/cda/fuente/cadena.py</code> (<code>texto_a_bits</code>)."],
    [`Hacemos XOR con la secuencia CCSDS de 255 bits (estado inicial en unos), reiniciada al comienzo del archivo. Es el aleatorizador de fuente del Lab 1: uno por archivo. Más adelante el enlace aplica otro, el whitening, uno por trama.`,
      "el ASCII tiene un 0 cada 8 bits y rachas repetidas. Después del XOR los unos y ceros quedan parejos: el sincronismo y el filtro de portadora no ven patrones del texto. Esta capa solo toca los datos; la cabecera, el relleno y el CRC que agrega el enlace los cubre el whitening.",
      "<code>src/cda/fuente/aleatorizador.py</code> (<code>ccsds255</code>) y <code>src/cda/fuente/cadena.py</code> (<code>SECUENCIA</code>)."]
  ][paso];
  let visual;
  if(paso===0){
    const ver=Math.max(1,Math.ceil(u*lineas.length));
    visual=tarjeta(`<pre>${sdrEsc(lineas.slice(0,ver).join("\n"))}</pre>`);
  }else{
    const a=plano.slice(0,n), b=canal.slice(0,n);
    const curvas=paso===1?[series("«"+c0+"» y «"+c1+"» en ASCII",colors.sim,sdrOndaBits(a,u))]:
      paso===2?[series("Bits en serie",colors.sim,sdrOndaBits(a,1)),series("Bits en serie, siguientes",colors.ref,sdrOndaBits(plano.slice(n,2*n),u).map(([x,y])=>[x+n,y]))]:
      [series("Antes del XOR",colors.ref,sdrOndaBits(a,1,1.5)),series("Secuencia CCSDS-255",colors.modelo,sdrOndaBits(pn.slice(0,n),u)),series("Bits al canal",colors.hw,sdrOndaBits(b,u,-1.5))];
    visual=graph("Bit","Valor",[...curvas,sdrEjes(0,paso===2?2*n:n,-1.6,2.6)]);
    if(paso===3){const unos=v=>v.reduce((s,x)=>s+x,0);
      visual+=tabla(["Bits","Primeros 16","Unos en los 1800"],[["Texto",sdrGrupos(a),sdrMiles(unos(plano))],["Al canal",sdrGrupos(b),sdrMiles(unos(canal))]]);}
  }
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota("Archivo, bytes y bits reales del ensayo de recuperación de texto. Sigue: los 1800 bits entran en un paquete de 2048.");
}
const MAN_FUENTES_PAQUETE=[
  "<code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace.paquetizar</code>) y <code>src/cda/sdr/parametros.py</code> (<code>payload_bits = 2048</code>).",
  "<code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace</code>) (cabecera seq, total, n_bits de 16 bits).",
  "<code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace</code>) (relleno con ceros hasta el bloque).",
  "<code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace</code>) (CRC-16/CCITT-FALSE, polinomio 0x1021).",
  "<code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace</code>) y <code>src/cda/fuente/aleatorizador.py</code> (CCSDS-255 por trama)."];
// Recepción: el paquete llega sin blanqueo y con el CRC ya verificado (fichas Whitening y CRC).
function sdrLeerPaqueteMan(paso){
  const P=sdrPaqueteReal(), r=P.U-P.L;
  const textos=[
    [`Leemos la cabecera: paquete ${P.seq} de ${P.N}, con ${sdrMiles(P.L)} bits válidos.`,"seq ubica el tramo en el mensaje y total dice cuántos faltan.",MAN_FUENTES_PAQUETE[1]],
    [r?`Conservamos ${sdrMiles(P.L)} bits de datos y descartamos los ${sdrMiles(r)} de relleno.`:`Conservamos los ${sdrMiles(P.L)} bits de datos: este paquete no tiene relleno.`,"n_bits separa el final del mensaje del relleno.","<code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace.despaquetizar</code>)."]
  ][paso];
  return sdrDiagramaPaquete(P,{pasos:{seq:0,total:0,nbits:0,datos:1,relleno:1},ver:["seq","total","nbits","datos","relleno","crc"],activo:["seq","datos"][paso]})+
    sdrPasoPaquete(...textos)+sdrNota(`Paquete ${P.seq} de ${P.N} · valores en hexadecimal. Llega después de quitar el blanqueo y de pasar el CRC. Sigue: la tasa efectiva.`);
}
function sdrPaqueteMan(paso){
  // El blanqueo tiene ficha propia (Whitening): la ida arma el paquete en 4 pasos y elige el tamaño.
  if(paso<4)return sdrArmarPaquete(paso,MAN_FUENTES_PAQUETE[paso]);
  const filas=[["768 bits","2¹⁸","3,3 kbit/s"],["1024 bits","2¹⁸","3,6 kbit/s"],["2048 bits","2¹⁸","1,5 kbit/s"],["2048 bits","2¹⁹","5,2 kbit/s"]];
  return sdrFilaPasos([["datos","Datos","1984 b","útiles"],["seq","Control","64 b","cab. + CRC"],["x-buf","Bloque","2048 b","búfer 2¹⁹"]],2,"2fr 1fr 1fr")+
    `<div class="sdr-compromiso c2">`+tabla(["Bloque","Búfer RX","Tasa útil medida"],filas.map((r,i)=>i===3?r.map(v=>`<strong>${v}</strong>`):r))+`</div>`+
    sdrPasoPaquete("Elegimos bloques de 2048 bits: el texto de 1800 bits entra en un solo paquete, con 184 bits de relleno.",
      "con un control fijo de 64 bits, el bloque grande desperdicia menos: con el búfer de 2¹⁹ la tasa sube 46 % frente a 1024 bits. Por qué hace falta ese búfer se ve al empezar la sincronización.",
      "barrido de tamaño de bloque (medianas de 3 corridas, banco a 915 MHz, TX −10 dB, texto de ≈ 12 000 bits).");
}
const SDR_CUADROS_TRAMA_MAN=[30,40,40];
function sdrTramaMan(paso,f=0){
  const u=f/(SDR_CUADROS_TRAMA_MAN[paso]-1), P=sdrPaqueteReal(), carga=P.blanco.slice(0,8);
  const bits=[...MAN_IDLE.slice(0,8),...MAN_ASM.slice(0,8),...carga];
  const etapas=[["paq","Tomar","2048 b","paquete"],["stf","Anteponer idle","64 b","352EF853 ×2"],["ltf","Agregar ASM","24 b","FAF320"]];
  const textos=[
    ["Tomamos el paquete aleatorizado de 2048 bits: cabecera, datos, relleno y CRC.","la trama no mira el contenido: lleva el paquete tal cual.",MAN_FUENTES_PAQUETE[0]],
    ["Adelante va el idle de Proximity-1, 0x352EF853 dos veces: 64 bits.","son bits conocidos que el receptor usa para encontrar la trama. La sincronización los busca junto con el ASM.",
      "<code>src/cda/sdr/parametros.py</code> (<code>idle_hex</code>)."],
    ["Después del idle va el ASM 0xFAF320: 24 bits. El preámbulo queda en 88 bits y la trama en 2136.",
      "marca el comienzo del paquete: el preámbulo de 88 bits es la plantilla que la sincronización correlaciona contra la señal.",
      "<code>src/cda/sdr/parametros.py</code> (<code>asm_hex</code>)."]
  ][paso];
  const fila=sdrFilaCampos([["stf","Idle",null,"64 b",paso>=1?"352EF853 ×2":"&nbsp;",paso>=1?(paso===1?"activo":""):"pend"],
    ["ltf","ASM",null,"24 b",paso>=2?"FAF320":"&nbsp;",paso>=2?(paso===2?"activo":""):"pend"],
    ["paq","Paquete",null,"2048 b","seq · datos · CRC",paso===0?"activo":""]],{columnas:"3fr 1.4fr 6fr"});   // mapa de la trama: dibujo, no se pulsa
  let visual;
  {
    const ver=paso===0?bits.slice(16):paso===1?bits.slice(0,8).concat(bits.slice(16)):bits;
    visual=graph("Bit (8 de cada campo)","Valor",[series(paso===0?"Paquete":"Trama",colors.sim,sdrOndaBits(ver,paso===0?u:1)),
      ...(paso>0?[{...series(paso===1?"Idle":"ASM",colors.ref,sdrOndaBits(paso===1?bits.slice(0,8):bits.slice(8,16),u).map(([x,y])=>[x+(paso===1?0:8),y])),dashed:true}]:[]),sdrEjes(0,24,-.3,1.3)]);
  }
  return sdrFilaPasos(etapas,paso,"repeat(3,minmax(0,1fr))")+`<p class="sdr-subtitulo">Mapa de la trama hasta este paso</p>`+fila+visual+sdrPasoPaquete(...textos)+
    sdrNota("Bits del preámbulo y del paquete reales; el gráfico muestra 8 bits de cada campo. La trama queda en 64 + 24 + 2048 = 2136 bits. Sigue: Forma de onda, donde cada bit pasa a dos mitades y a muestras.");
}
// ---- Forma de onda y nivel del TX (ida) ----
const SDR_CUADROS_ONDA_MAN=[40,40,56,48,40,40,30];
function sdrOndaMan(paso,f=0){
  const u=f/(SDR_CUADROS_ONDA_MAN[paso]-1), {beta}=MAN, cb=Math.cos(beta), sb=Math.sin(beta);
  const bits=[1,0,0,1,1,0], m=sdrMitades(bits), n=m.length*40;
  const lin=Array.from({length:n},(_,k)=>{let s=0;m.forEach((v,j)=>{for(const d of [-n,0,n]){const i=k-j*40+120+d;if(i>=0&&i<241)s+=v*MAN_PULSO[i]/40;}});return s;});
  const picoX=Math.max(...lin.map(Math.abs)), pico=Math.max(cb,sb*picoX), bo=10**(sdrControles.bo/20);
  const etapas=[["entrada","Codificar","±1","mitades"],["grilla","Muestrear","× 40","muestras"],["pulsos","Filtrar","241 coef.","bordes"],
    ["x-port","Sumar","cos β","portadora"],["escala","Escalar","÷ pico","× 2¹⁴"],["salida","Transmitir",sdrDbm(7-10+MAN_FORMA_DB),"TX −10 dB"],["x-espectro","Medir","93,6 kHz","analizador"]];
  const textos=[
    ["Los bits de la trama pasan a mitades ±1: 1 → (+1, −1), 0 → (−1, +1).","las mitades son lo que se va a filtrar; el signo de cada par lleva el bit.","<code>src/cda/modulacion/mapeo.py</code> (<code>codificar_manchester</code>)."],
    ["Cada mitad se pone en la grilla de 40 muestras, con ceros entre medio: 64 000 mitades/s × 40 = 2,56 MS/s. La trama de 2136 bits (4272 mitades) ocupa 170 880 muestras: 66,75 ms.","el filtro necesita varias muestras por mitad para dibujar el pulso. El Lab usa L = 8 (512 kS/s), por debajo del mínimo del AD9363 (2,083 MS/s sin FIR); L = 40 es el menor múltiplo de 8 que lo supera.",
      "<code>src/cda/sdr/parametros.py</code> (<code>ParametrosManchester.L = 40</code>)."],
    ["Cada impulso se reemplaza por el pulso de bordes: raíz de coseno alzado β = 0,35, 6 mitades de largo, 241 coeficientes normalizados a suma 1 y multiplicados por 40.",
      "suaviza las transiciones y limita la banda a (1 + 0,35) × 64 kHz = 86,4 kHz. La convolución es circular para que la trama repetida en el búfer cíclico no tenga saltos en la unión.",
      "<code>src/cda/sdr/manchester.py</code> (<code>TramaManchester</code>, <code>filtro_bordes</code>)."],
    ["La señal compleja es s = cos β + j sin β·x, con β = 60°: I es una constante (la portadora residual) y Q lleva los datos.",
      "es la modulación del Lab 3 con índice β: la portadora lleva cos² 60° = 25 % de la potencia y sirve de referencia de fase y frecuencia en el receptor.",
      "<code>src/cda/sdr/manchester.py</code> (<code>s = cos β + j sin β·x</code>)."],
    [`Dividimos por el pico de I o Q (${num(pico,3)} en este ejemplo) y multiplicamos por 2¹⁴ = 16 384 cuentas y por el backoff de ${num(sdrControles.bo,0)} dB.`,
      "el pico queda en el fondo de escala del DAC sin recortar. Por la portadora constante y el pulso, la potencia media queda 2,48 dB debajo del pico (QPSK: 0,745 dB).",
      "<code>src/cda/sdr/radio.py</code> (<code>factores_forma</code>; <code>fondo_escala_tx = 2**14</code>)."],
    [`Con el TX en −10 dB, la salida es 7 dBm − 10 dB − 2,48 dB = ${sdrDbm(7-10+MAN_FORMA_DB)} de potencia media.`,
      "7 dBm es el fondo de escala del TX del Pluto+ que usa el presupuesto; −10 dB es el punto de trabajo del banco, elegido en Canal real.",
      "<code>src/cda/sdr/radio.py</code> (<code>presupuesto</code>, <code>p_fs_tx_dbm = 7.0</code>); punto de trabajo de los barridos."],
    ["El analizador muestra la ida a 915 MHz: la línea angosta de la portadora en el centro y un lóbulo de datos a cada lado. Entre los marcadores hay 93,6 kHz; a 45 cm, la ida con TX −10 dB queda unos 20 dB sobre el piso.",
      "Manchester no tiene energía en el centro: los datos quedan a los costados y la portadora se ve sola. La banda nominal es 86,4 kHz; el marcador se puso a ojo en los bordes. Confirma además que no hay otra emisión encima; el analizador mide en el aire, no en la entrada del RX.",
      "captura <code>presentacion/analizador/man.jpg</code> (Anritsu MS2038C, 14/12/2026)."]
  ][paso];
  let visual="";
  const tiempo=k=>k/80, xs=Array.from({length:n},(_,k)=>k);
  if(paso===0)visual=graph("Bit","Valor de la mitad",[series("Mitades",colors.hw,sdrHasta(m.flatMap((v,j)=>[[j/2,v],[(j+1)/2,v]]),u)),sdrEjes(0,6,-1.3,1.3)]);
  else if(paso===1)visual=graph("Bit","Valor",[{...series("Impulso cada 40 muestras",colors.hw,sdrHasta(m.map((v,j)=>[j/2+1/4,v]),u)),scatter:true},sdrEjes(0,6,-1.3,1.3)]);
  else if(paso===2)visual=graph("Bit","Valor",[series("Mitades",colors.ref,m.flatMap((v,j)=>[[j/2,v],[(j+1)/2,v]]),true),series("Después del pulso de bordes",colors.hw,sdrHasta(xs.map(k=>[tiempo(k+20),lin[k]]),u)),sdrEjes(0,6,-1.3,1.3)]);
  else if(paso<5){
    const g=paso===4?bo/pico:1;
    visual=graph("Bit",paso===4?"Fracción del fondo de escala":"Amplitud",[series("I · portadora residual",colors.sim,sdrHasta(xs.map(k=>[tiempo(k+20),cb*g]),paso===3?u:1)),
      series("Q · datos (sin β·x)",colors.hw,sdrHasta(xs.map(k=>[tiempo(k+20),sb*lin[k]*g]),paso===3?u:1)),...(paso===4?[series("Fondo de escala",colors.ref,[[0,1],[6,1]],true)]:[]),sdrEjes(0,6,-1.3,1.3)]);
  }else if(paso===5){
    const pasos=[["Fondo de escala TX",7],["Ganancia TX",-10],["Forma de onda",MAN_FORMA_DB]];let acc=0;
    const ver=Math.max(1,Math.ceil(u*3));
    visual=tabla(["Término","Valor","Acumulado"],pasos.slice(0,ver).map(([t,v])=>{acc+=v;return [t,t==="Fondo de escala TX"?sdrDbm(v):sdrDb(v),sdrDbm(acc)];}));
  }else visual=sdrFotoAnalizador("man","Nuestras tramas Manchester a 915 MHz · span 500 kHz · RBW 3 kHz · promedio de 10: portadora residual en el centro y datos a los costados; Δ entre marcadores 93,6 kHz");
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota("Seis bits de ejemplo (1 0 0 1 1 0). Sigue: el canal, real y emulado.");
}
// ---- Canal de la ida: banco, emulador y comparación ----
const MAN_CAL="la calibración del emulador (<code>CALIBRACION</code> en <code>packages/pluto-emu/src/plutoemu/perfiles.py</code>)";
const MAN_S1="barrido S1 de la ida (<code>presentacion/sdr-datos.js</code>)";
const MAN_PERDIDA=[[-35,63.49],[-30,64.28],[-25,64.12],[-20,64.42],[-15,64.59]];   // calibración del emulador, perdida_db.man.puntos
const sdrQfun=x=>{const t=1/(1+.5*Math.abs(x/Math.SQRT2)),y=t*Math.exp(-(x*x/2)-1.26551223+t*(1.00002368+t*(.37409196+t*(.09678418+t*(-.18628806+t*(.27886807+t*(-1.13520398+t*(1.48851587+t*(-.82215223+t*.17087277)))))))));return x>=0?y/2:1-y/2;};
const sdrBERMan=eb=>sdrQfun(Math.sqrt(2*.75*10**(eb/10)));   // Lab 3: Q(√(2 sin²β·Eb/N0)), β = 60°
const SDR_CUADROS_CANAL_MAN=[30,30,40,40];
const SDR_CUADROS_CANAL_EMU_MAN=[40,40,40,40];
function sdrCanalRealMan(paso,f=0){
  const u=f/(SDR_CUADROS_CANAL_MAN[paso]-1);
  const etapas=[["c-montaje","Montar","1R1T","15 cm"],["c-piso","Apagar","−42,2 dBFS","piso RX"],
    ["c-perdida","Medir","64,28 dB","pérdida"],["c-rx","Recibir",sdrDbm(7-10+MAN_FORMA_DB-64.28),"entrada RX"]];
  const textos=[
    ["Un solo Pluto+ en firmware 1R1T transmite y recibe: TX a 915 MHz, RX sintonizado en 914,8 MHz (FI de 200 kHz), ganancia RX 60 dB, antenas TX1 y RX1 a 15 cm.",
      "con una sola placa el TX y el RX comparten el cristal: el corrimiento de frecuencia medido fue 0,17 Hz. 915 MHz cae en la banda ISM y en el rango del analizador.",
      "foto <code>presentacion/analizador/montaje.jpg</code>."],
    ["Con el TX apagado, el RX mide su propio ruido: −42,2 dBFS de potencia media, sin ninguna trama detectada.",
      "es el piso contra el que se mide todo lo demás: la potencia de la señal y la Eᵦ/N₀ por potencia se calculan sobre él.",
      `${MAN_CAL} (<code>hw.man</code>, captura de falsas detecciones del banco).`],
    ["Comparando la potencia recibida con el presupuesto en 5 ganancias de TX (−35 a −15 dB), la pérdida entre antenas da 64,28 dB, con desvío 0,38 dB.",
      "una pérdida que no cambia con la ganancia confirma que el modelo es lineal en ese rango: se puede usar el mismo valor en el emulador.",
      `${MAN_CAL} (<code>perdida_db.man</code>, barrido S1 de la ida).`],
    [`Con TX −10 dB entran ${sdrDbm(7-10+MAN_FORMA_DB-64.28)} al RX; con 60 dB de ganancia el pico del ADC llega a −1,8 dBFS, sin saturar.`,
      "a TX −5 dB el ADC ya satura (0 dBFS): −10 dB deja el mayor nivel sin recortar.",
      "<code>src/cda/sdr/radio.py</code> (<code>presupuesto</code> con pérdida 64,28 dB); picos en la tabla de ganancia de los barridos."]
  ][paso];
  let visual="";
  if(paso===0)visual=sdrFotoAnalizador("montaje","Banco del 14/12/2026: computadora, Pluto+ y analizador Anritsu MS2038C");
  else if(paso===1)visual=tabla(["Medida","Valor"],[["Potencia media con TX apagado","−42,2 dBFS"],["Frecuencia RX","914,8 MHz"],["Muestreo","2,56 MS/s"]]);
  else if(paso===2)visual=graph("Ganancia TX [dB]","Pérdida [dB]",[{...series("Pérdida medida",colors.hw,sdrHasta(MAN_PERDIDA,u)),scatter:true},series("Media 64,28 dB",colors.ref,[[-37,64.28],[-13,64.28]],true),sdrEjes(-37,-13,62,66)]);
  else visual=graph("Ganancia TX [dB]","Pico del ADC [dBFS]",[{...series("Medido en el banco",colors.hw,sdrHasta([[-20,-10.7],[-15,-6.6],[-10,-1.8],[-5,0]],u)),scatter:true},series("Fondo de escala",colors.ref,[[-22,0],[-3,0]],true),sdrEjes(-22,-3,-12,1)]);
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota("Todas las cifras son medidas del banco del 14/12/2026, salvo la entrada al RX, que sale del presupuesto con la pérdida medida. La captura del analizador está en Forma de onda; el techo de EVM, en Eᵦ/N₀ por potencia.");
}
function sdrCanalEmuladoMan(paso,f=0){
  const u=f/(SDR_CUADROS_CANAL_EMU_MAN[paso]-1), tx=7-10+MAN_FORMA_DB, rx=tx-64.28;
  const etapas=[["m-perdida","Aplicar","lo medido","pérdida · piso · CFO"],["m-ruidotx","Sumar","−17,1 dB","ruido TX"],
    ["m-canal","Filtrar","sin FIR","plano"],["m-iq","Desbalancear","2,70°","I/Q"]];
  const textos=[
    ["Aplica lo medido en el banco (Canal real): atenúa 64,28 dB, suma el ruido del RX al nivel del piso (fondo de escala efectivo −4,70 dBm, figura de ruido efectiva 2,70 dB) y gira la señal 0,17 Hz con 0,087 Hz de ancho de línea.",
      "son medidas, no ajustes: con ellas el emulador da la misma potencia en el RX y la misma relación con su ruido que el banco, en cualquier ganancia de TX.",
      `${MAN_CAL} (<code>perdida_db.man</code>, <code>hw.man</code>, <code>cfo_residual.man</code>); <code>packages/pluto-emu/src/plutoemu/perfiles.py</code> (<code>CALIBRACION["man"]</code>).`],
    ["Suma un ruido proporcional a la señal del TX, 17,1 dB por debajo de ella en la banda de 2,56 MHz. Es un valor <strong>ajustado</strong>: se eligió para que el emulador dé el techo de EVM del banco, 34,97 dB a TX −20 dB.",
      "es el único parámetro ajustado: sin él el emulador no tendría el techo de EVM que muestra el banco (se explica en Eᵦ/N₀ por potencia). Medirlo directamente no se pudo: la cota que dio la medición no era usable.",
      `${MAN_CAL} (<code>ruido_tx_rel_db.man</code>, ajuste por bisección).`],
    ["No aplica filtro de canal: la respuesta medida en la banda de datos (143,7 a 256,3 kHz en la FI) es plana, con 0,04 dB rms de rizado.",
      "un filtro corto que copiara ese rizado no cambia el techo de EVM; agregarlo solo sumaría parámetros sin efecto.",
      `${MAN_CAL} (<code>canal_en_banda.man</code>); <code>simulador_medido.py</code> (<code>canal = None</code>).`],
    ["Aplica el desbalance I/Q medido con un tono: −0,042 dB de ganancia y 2,70° de fase (imagen a −32,5 dB).",
      "con la portadora sobre I y los datos en Q, un error de fase entre ramas pasa un poco de portadora a Q; a −32,5 dB queda debajo del techo de EVM.",
      `${MAN_CAL} (<code>tono250</code>); <code>simulador_medido.py</code> (<code>IQ_GANANCIA_DB</code>, <code>IQ_FASE_DEG</code>).`]
  ][paso];
  const escalera=[["Salida TX",tx],["Entrada RX",rx],["Ruido térmico en 2,56 MHz",-106.89],["Ruido del TX en la entrada",rx-17.1]];
  const visual=graph("Etapa","Potencia [dBm]",[series("Señal",colors.hw,sdrHasta([[0,tx],[1,rx]],paso===0?u:1)),
    series("Ruido térmico del RX",colors.ref,[[1,-106.89],[2,-106.89]],true),
    ...(paso>=1?[series("Ruido del TX (ajustado)",colors.sim,[[0,tx-17.1],[1,rx-17.1]].slice(0,paso===1?Math.max(1,Math.ceil(2*u)):2),true)]:[]),sdrEjes(0,2,-112,0)])+
    tabla(["Nivel","Valor"],escalera.slice(0,paso===0?3:4).map(([t,v])=>[t,sdrDbm(v)]));
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota("Niveles con TX −10 dB. El ruido del TX en dBm se deduce del valor ajustado; el resto sale del presupuesto con la pérdida medida.");
}
const SDR_CUADROS_COMPARA_MAN=[50,60];
function sdrRealVsEmuladoMan(paso,f=0){
  const u=f/(SDR_CUADROS_COMPARA_MAN[paso]-1), {banco:B,cal:C}=BARRIDO_S1.man;
  const etapas=[["v-det","Barrer","−80 a −5 dB","detección"],["v-evm","Comparar","Eᵦ/N₀","EVM y potencia"]];
  const det=r=>[r[0],100*r[1]/r[2]], curva=(d,fn)=>sdrHasta(d.map(fn).filter(Boolean),u);
  const col=k=>r=>r[k]!=null?[r[0],r[k]]:null;
  const textos=[
    ["Barremos la ganancia del TX de −80 a −5 dB en pasos de 5 dB, en el banco (50 tramas por punto) y en el emulador calibrado (20 por punto).",
      "la detección muestra dónde está el borde del enlace: en el banco aparece entre −70 y −65 dB, en el emulador entre −75 y −65.",`${MAN_S1}; emulador en <code>presentacion/sdr-datos.js</code> (<code>BARRIDO_S1.man.cal</code>).`],
    ["Las dos Eᵦ/N₀ del emulador siguen a las del banco: la de EVM en la subida y en el techo, la de potencia en su pendiente de 1 dB por dB.",
      "el techo es lo único que se ajustó; que la subida y la pendiente coincidan sin ajuste confirma la pérdida y el piso del RX. Por qué las dos estimaciones se separan se ve en Eᵦ/N₀ por potencia; la BER del banco y la del emulador, en la Curva de BER.",
      `${MAN_CAL} (<code>piso_evm.man</code>); <code>BARRIDO_S1.man</code>.`]
  ][paso];
  const visual=paso===0?graph("Ganancia TX [dB]","Detección [%]",[series("Banco",colors.hw,curva(B,det)),series("Emulador calibrado",colors.sim,curva(C,det)),sdrEjes(-80,-5,0,105)]):
    graph("Ganancia TX [dB]","Eᵦ/N₀ [dB]",[series("Por EVM, banco",colors.hw,curva(B,col(5))),series("Por EVM, emulador",colors.sim,curva(C,col(5))),
      series("Por potencia, banco",colors.hw,curva(B,col(6)),true),series("Por potencia, emulador",colors.sim,curva(C,col(6)),true),sdrEjes(-80,-5,-2,62)]);
  return sdrFilaPasos(etapas,paso,"repeat(2,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota("Barrido de ganancia hecho con bloques de 1024 bits (antes de pasar a bloques de 2048 bits).");
}
// ---- Decisión, métricas y ensayo de la ida ----
const SDR_CUADROS_DECISION_MAN=[56,40,40,40,40,30];
function sdrDecisionMan(paso,f=0){
  const C=sdrCapturaMan(), u=f/(SDR_CUADROS_DECISION_MAN[paso]-1), n=24, sb=Math.sin(MAN.beta);
  const bl=C.blandos.slice(0,n), env=C.carga.slice(0,n);
  const etapas=[["x-filtro","Filtrar","281 coef.","pulso de bit"],["x-muestras","Muestrear","cada 80","desde k"],["escala","Normalizar","÷ "+num(C.escala,1),"→ ±1"],
    ["x-bit","Detectar","Q > 0 → 1",`${C.errores} errores`],["v-evm","Medir",`EVM ${num(100*C.evm,1)} %`,"rms"],["v-pot","Calcular",num(C.ebn0,1)+" dB","Eᵦ/N₀"]];
  const textos=[
    ["Pasa Q por el filtro acoplado al bit entero: el pulso de la primera mitad menos el de la segunda (241 + 40 = 281 coeficientes). Parte de la Q orientada de Sincronización, no de la Q ya filtrada con media celda: aquella solo sirvió para correlacionar.",
      "suma la mitad positiva y resta la negativa: la salida en el centro del bit es la diferencia entre las dos mitades, con el ruido de las dos promediado. Es el detector del Lab 3. Daría lo mismo partir de la Q filtrada y restar las dos mitades, porque el pulso de bit es el de media celda menos su copia corrida; a diferencia de QPSK, acá no hay corrimiento de frecuencia entre los dos filtros que obligue a filtrar de nuevo.",
      `${MAN_FUENTE}, paso 5 (<code>pulso_bit</code>, <code>y</code>).`],
    [`Toma una muestra por bit en la grilla que fijó la sincronización: k + (88 + i)·80 + 280, donde 280 es el retardo del filtro. Hay ${C.blandos.length} bits de carga en la captura de ejemplo.`,
      "la grilla la fijó la sincronización al encontrar el preámbulo; acá solo se recorre.",`${MAN_FUENTE}, paso 5 (<code>idx</code>).`],
    [`Divide por la escala esperada, A_c·tan β·E_p = ${num(C.ac,3)} × ${num(Math.tan(MAN.beta),3)} × ${num(C.ep,1)}: los bits quedan en ±1.`,
      "la amplitud de la portadora A_c mide la ganancia del canal sin mirar los datos; con ella los valores blandos no dependen del nivel recibido.",`${MAN_FUENTE}, paso 5 (<code>escala = ac·tan β·ep</code>).`],
    [`Decide por el signo: positivo es 1, negativo es 0. Sobre ${C.blandos.length} bits conocidos hay ${C.errores} errores.`,
      "Manchester pone el bit en el orden de las mitades; después del filtro solo queda el signo. No hay ambigüedad de fase: la portadora fijó el sentido de Q.",`${MAN_FUENTE}, paso 5 (<code>bits = blandos &gt; 0</code>).`],
    [`El EVM es la dispersión rms de los valores blandos alrededor de ±1: ${num(100*C.evm,1)} %, es decir SNR = ${num(C.snr,1)} dB.`,
      "mide el ruido que de verdad llega al detector, incluido el del TX, sin necesidad de conocer los bits enviados.",`${MAN_FUENTE} (<code>evm</code>, <code>snr</code>).`],
    [`Pasa a Eᵦ/N₀ = SNR − 3 dB − 10·log(sin² β) = ${num(C.snr,1)} − 3,0 + 1,2 = ${num(C.ebn0,1)} dB (${num(C.eb,0)} dB en el ejemplo).`,
      "−3 dB porque el filtro de bit junta dos mitades; sin² β descuenta la potencia de la portadora residual, que no lleva datos. Los valores del banco y su techo se comparan en Eᵦ/N₀ por potencia.",
      `${MAN_FUENTE} (<code>ebn0_db</code>).`]
  ][paso];
  let visual;
  if(paso<2){
    const a=C.idx[0]-40, b=C.idx[n-1]+40, xs=[];for(let k=a;k<=b;k+=4)xs.push(k);
    const xb=k=>(k-C.idx[0])/80;
    visual=graph("Bit de la carga","Salida del filtro de bit",[series("y = Q filtrada con el pulso de bit",colors.sim,sdrHasta(xs.map(k=>[xb(k),C.y[k]/C.escala]),paso===0?u:1)),
      ...(paso===1?[{...series("Muestras tomadas",colors.hw,sdrHasta(C.idx.slice(0,n).map(k=>[xb(k),C.y[k]/C.escala]),u)),scatter:true}]:[]),sdrEjes(-.5,n-.5,-1.8,1.8)]);
  }else{
    const ver=sdrHasta(bl.map((v,i)=>[i,v]),paso===5?1:u), ok=ver.filter(([i,v])=>(v>0)===!!env[i]), mal=ver.filter(([i,v])=>(v>0)!==!!env[i]);
    visual=graph("Bit de la carga","Valor blando",[{...series(paso===3?"Decidido bien":"Valor blando",colors.sim,paso===3?ok:ver),scatter:true},
      ...(paso===3&&mal.length?[{...series("Decidido mal",colors.hw,mal),scatter:true}]:[]),
      series("Ideal +1 (bit 1)",colors.ref,[[-.5,1],[n-.5,1]],true),series("Ideal −1 (bit 0)",colors.ref,[[-.5,-1],[n-.5,-1]],true),
      ...(paso>=3?[series("Umbral 0",colors.modelo,[[-.5,0],[n-.5,0]],true)]:[]),
      ...(paso===4?[series("Error respecto de ±1",colors.hw,ver.flatMap(([i,v])=>[[i,v],[i,Math.sign(v)],[i,null]]).filter(p=>p[1]!==null))]:[]),sdrEjes(-.5,n-.5,-1.8,1.8)]);
    if(paso>=3)visual+=tabla(["Bit",...Array.from({length:8},(_,i)=>i)],[["Enviado",...env.slice(0,8)],["Blando",...bl.slice(0,8).map(v=>sdrSigno(v,2))],["Decidido",...C.decididos.slice(0,8)]]);
  }
  return sdrFilaPasos(etapas,paso,"repeat(3,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota(`Misma captura sintética de la sincronización (Eᵦ/N₀ ${num(C.eb,0)} dB, CFO ${sdrFrec(C.cfo)}). Se muestran ${n} de sus ${C.blandos.length} bits de carga.`);
}
const SDR_CUADROS_POTENCIA_MAN=[30,30,30,30,60];
function sdrPotenciaMan(paso,f=0){
  const u=f/(SDR_CUADROS_POTENCIA_MAN[paso]-1), B=BARRIDO_S1.man.banco, off=-42.2, snr=55.43-19.03, on=off+10*Math.log10(1+10**(snr/10));
  const etapas=[["c-piso","Apagar","−42,2 dBFS","P_off"],["c-rx","Encender",num(on,1).replace("-","−")+" dBFS","P_on"],["v-pot","Restar",num(snr,1)+" dB","S/N en fs"],
    ["escala","Escalar","+19,03 dB","fs/Rb = 80"],["v-evm","Comparar","55,4 dB","vs EVM 36,7"]];
  const textos=[
    ["Toma el piso del RX con el TX apagado, medido en el banco (Canal real): −42,2 dBFS.","es N, el ruido del RX en toda la banda de 2,56 MHz.",`${MAN_CAL} (<code>hw.man</code>).`],
    [`Con el TX encendido a −10 dB, mide la potencia media total, señal más ruido: unos ${num(on,1).replace("-","−")} dBFS.`,"incluye la portadora residual: la convención del Lab 3 cuenta toda la potencia de la señal.",
      "valor deducido de la Eᵦ/N₀ por potencia medida (55,4 dB) y el piso; <code>src/cda/sdr/puesta_en_marcha.py</code> (<code>medir_ebn0</code>)."],
    [`Resta el ruido y divide: (P_on − P_off)/P_off = ${num(snr,1)} dB.`,"es la relación señal a ruido en toda la banda muestreada, no en la de los datos.","<code>src/cda/sdr/puesta_en_marcha.py</code> (<code>medir_ebn0</code>)."],
    ["Multiplica por fs/Rb = 2,56 MHz / 32 kbit/s = 80, es decir +19,03 dB: Eᵦ/N₀ = 55,4 dB.","pasa de potencia por muestra a energía por bit: cada bit dura 80 muestras.","<code>src/cda/sdr/puesta_en_marcha.py</code> (<code>medir_ebn0</code>)."],
    ["Contra la ganancia de TX, la Eᵦ/N₀ por potencia sigue subiendo; la de EVM se aplana en el techo de 34,97 dB. A TX −10 dB: 55,4 frente a 36,7 dB.",
      "la potencia se mide contra el ruido del RX con el TX apagado; el EVM ve además el ruido que agrega el propio TX, que crece junto con la señal. Por eso, en el banco, más ganancia no mejora la ida: solo acerca el ADC a la saturación. Para el margen del enlace manda la de EVM.",`${MAN_S1}; ${MAN_CAL} (<code>piso_evm.man</code>: 34,97 dB).`]
  ][paso];
  const visual=paso<4?tabla(["Medida","Valor"],[["P_off · TX apagado","−42,2 dBFS"],["P_on · TX −10 dB",num(on,1).replace("-","−")+" dBFS"],["(P_on − P_off)/P_off",num(snr,1)+" dB"],["× fs/Rb = 80","+19,03 dB"],["Eᵦ/N₀ por potencia","55,4 dB"]].slice(0,paso+1+(paso===3?1:0)))+
      graph("Etapa","Nivel [dB]",[series("Cálculo",colors.sim,sdrHasta([[0,off],[1,on],[2,snr],[3,55.43]].slice(0,paso+1),u)),sdrEjes(0,3,-50,60)]):
    graph("Ganancia TX [dB]","Eᵦ/N₀ [dB]",[series("Por potencia",colors.hw,sdrHasta(B.filter(r=>r[6]!=null).map(r=>[r[0],r[6]]),u)),series("Por EVM",colors.sim,sdrHasta(B.filter(r=>r[5]!=null).map(r=>[r[0],r[5]]),u)),series("Techo de EVM 34,97 dB",colors.ref,[[-65,34.97],[-5,34.97]],true),sdrEjes(-67,-3,0,62)]);
  return sdrFilaPasos(etapas,paso,"repeat(5,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+sdrNota("Banco del 14/12/2026, TX −10 dB, RX 60 dB.");
}
const SDR_CUADROS_BER_MAN=[50,40,40,30];
function sdrCurvaBERMan(paso,f=0){
  const u=f/(SDR_CUADROS_BER_MAN[paso]-1), {banco:B,cal:C}=BARRIDO_S1.man, ber=r=>r[4]&&r[3]?[r[5],r[3]/r[4]]:null;
  const etapas=[["x-teoria","Calcular","Q(·)","teoría"],["e-tx","Medir","banco","2 puntos"],["e-rx","Emular","emulador","3 puntos"],["e-ber","Leer","BER 0","desde TX −55"]];
  const textos=[
    ["La teoría del Lab 3 para Manchester con portadora residual: BER = Q(√(2 sin²β·Eᵦ/N₀)), con sin² 60° = 0,75.","solo el 75 % de la potencia lleva datos: la curva queda 1,25 dB a la derecha de la de BPSK.","Lab 3; <code>src/cda/sdr/manchester.py</code>."],
    ["En el banco hubo errores en dos puntos: TX −65 dB (BER 0,12 a 2,0 dB) y TX −60 dB (8,1·10⁻³ a 4,5 dB).",
      "quedan por encima de la teoría. La Eᵦ/N₀ por EVM se calcula contra los bits decididos: con muchos errores subestima el ruido y corre los puntos a la derecha.",MAN_S1],
    ["El emulador calibrado da errores en TX −70, −65 y −60 dB, con la misma separación respecto de la teoría.","coinciden con el banco: la caída de la BER se reproduce sin ajustar nada para esta curva.","<code>presentacion/sdr-datos.js</code> (<code>BARRIDO_S1.man.cal</code>, 20 tramas por punto)."],
    ["Desde TX −55 dB (Eᵦ/N₀ ≈ 8 dB) no hubo errores en 51 200 bits por punto. En simulación la pérdida frente a la teoría fue de 0,0 a 0,2 dB.",
      "el punto de trabajo, TX −10 dB, tiene más de 25 dB de margen sobre el borde.",`${MAN_S1}.`]
  ][paso];
  const teoria=sample(-2,10,49,sdrBERMan).filter(([,v])=>v>1e-6);
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+
    graph("Eᵦ/N₀ por EVM [dB]","BER",[series("Teoría del Lab 3",colors.ref,paso===0?sdrHasta(teoria,u):teoria,true),
      ...(paso>=1?[{...series("Banco",colors.hw,sdrHasta(B.map(ber).filter(Boolean),paso===1?u:1)),scatter:true}]:[]),
      ...(paso>=2?[{...series("Emulador calibrado",colors.sim,sdrHasta(C.map(ber).filter(Boolean),paso===2?u:1)),scatter:true}]:[])],{log:true})+
    sdrPasoPaquete(...textos)+sdrNota("Los puntos con BER 0 no se pueden dibujar en escala logarítmica. Los conteos de cada punto están en Contar tramas y errores.");
}
function sdrEnsayoMan(paso,f=0){
  const B=BARRIDO_S1.man.banco, u=f/29;
  const etapas=[["e-tx","Transmitir","1 trama","carga conocida"],["e-rx","Leer","50 búferes","¿hay trama?"],["e-ber","Comparar","bit a bit","errores / bits"]];
  const textos=[
    ["El TX repite una trama con carga conocida (semilla fija) y el RX la busca en 50 lecturas independientes.","sin capa de enlace: no hay CRC que descarte nada, y cada bit recibido se compara con el enviado.","<code>src/cda/sdr/enlace.py</code> (<code>ensayo_ber</code>, <code>n_tramas = 50</code>)."],
    ["Para cada ganancia de TX cuenta en cuántas de las 50 lecturas aparece la trama (columna Detectadas).","una lectura sin trama no suma bits: la detección se cuenta aparte de la BER. Cómo cae la detección con la ganancia se ve en Real frente a emulado.",MAN_S1],
    ["Compara bit a bit la carga recibida con la enviada y cuenta los errores, sobre 1024 bits por trama detectada.","con bits conocidos el error se cuenta directo, sin suponer nada sobre el ruido. Los puntos con errores son los que se dibujan en la Curva de BER.",MAN_S1]
  ][paso];
  const ver=Math.ceil((paso+1+u)/3*B.length);
  return sdrFilaPasos(etapas,paso,"repeat(3,minmax(0,1fr))")+
    tabla(["TX","Detectadas","Errores / bits","BER"],B.filter(x=>x[0]>=-70&&x[0]<=-50).slice(0,Math.max(1,ver)).map(x=>[sdrDb(x[0]),`${x[1]}/${x[2]}`,x[4]?`${sdrMiles(x[3])} / ${sdrMiles(x[4])}`:"—",x[4]?yprob(x[3]/x[4]):"—"]))+
    sdrPasoPaquete(...textos)+sdrNota("Barrido de ganancia del banco, 50 lecturas por punto, tramas de 1024 bits (antes de pasar a bloques de 2048 bits).");
}
// ---- CRC, recuperación y archivo de la ida ----
const SDR_CUADROS_RECUP_MAN=[30,60,40,30,30];
function sdrRecuperacionMan(paso,f=0){
  const u=f/(SDR_CUADROS_RECUP_MAN[paso]-1), T=170880, B=524288;
  const etapas=[["paq","Cargar","1 paquete","búfer TX"],["x-buf","Leer","2¹⁹","muestras"],["x-rho","¿Hay trama?","sí","idle + ASM"],["crc","Verificar","0 fallidos","CRC"],["datos","Guardar","1/1","1,2 s"]];
  const textos=[
    ["El texto entra en un solo paquete. El TX lo carga en su búfer cíclico y lo repite sin pausa.","el enlace no tiene vuelta: en lugar de pedir retransmisiones, repite hasta que el RX tiene una copia válida.","<code>src/cda/sdr/enlace.py</code> (<code>Enlace.enviar</code>, <code>transmitir_lote</code>)."],
    ["El RX lee 2¹⁹ muestras (204,8 ms) desde un punto cualquiera de la repetición.","con ese búfer entran al menos dos tramas enteras: alcanza una lectura.","<code>src/cda/sdr/pluto.py</code> (<code>crear_par</code>)."],
    ["La sincronización encuentra las tramas enteras de la lectura con idle + ASM.","cada trama encontrada es una copia completa del paquete.",`${MAN_FUENTE} (<code>recibir_todas</code>).`],
    ["Cada copia se desaleatoriza y pasa el CRC: en el ensayo por aire hubo 0 copias fallidas.","solo una copia con CRC correcto puede escribir en el mensaje.",`<code>src/cda/sdr/enlace.py</code> (<code>despaquetizar</code>); ${MAN_REC}.`],
    ["Con el paquete 0 de 1 guardado, el mensaje está completo: 1800 bits en 1 lectura y 1,22 s, 1,48 kbit/s útiles.",
      "el tiempo incluye cargar el TX y procesar; la trama sola dura 66,75 ms. En el emulador, con la misma cadena, tomó 0,55 s.",`${MAN_REC}; emulador en <code>presentacion/registros/recuperado/comparacion_texto/20261216_190535_texto_sim-medido/resumen.json</code>.`]
  ][paso];
  const off=Math.round((paso===1?u:.37)*T), tramas=[];for(let a=-off;a<B;a+=T)tramas.push([a,a+T]);
  const barra=`<div class="sdr-lectura">${tramas.map(([a,b])=>{const l=Math.max(0,a),r=Math.min(B,b),entera=a>=0&&b<=B;
      return `<span class="${entera?"entera":"cortada"}" style="left:${100*l/B}%;width:${100*(r-l)/B}%">${entera&&paso>=2?(paso>=3?"CRC ok":"trama"):""}</span>`;}).join("")}</div>
      <div class="sdr-lectura-eje"><span>0</span><span>2¹⁹ muestras · 204,8 ms</span></div>`;
  return sdrFilaPasos(etapas,paso,"repeat(3,minmax(0,1fr))")+(paso>=1?barra:"")+
    (paso===4?tabla(["","Banco (aire)","Emulador"],[["Paquetes","1/1","1/1"],["Lecturas","1","1"],["CRC fallidos","0","0"],["Tiempo","1,22 s","0,55 s"],["Tasa útil","1,48 kbit/s","3,27 kbit/s"],["Eᵦ/N₀ por EVM","31,0 dB","31,5 dB"]]):"")+
    sdrPasoPaquete(...textos)+sdrNota("TX −10 dB, RX 60 dB, 915 MHz.");
}
const SDR_CUADROS_ARCHIVO_MAN=[30,40,40,40];
function sdrTextoRecuperadoMan(paso,f=0){
  const u=f/(SDR_CUADROS_ARCHIVO_MAN[paso]-1), plano=sdrBitsTexto(MAN_TEXTO), pn=sdrPN(1800), canal=plano.map((b,i)=>b^pn[i]);
  const etapas=[["datos","Recortar","1800 bits","n_bits"],["x-pn","Desaleatorizar","XOR","fuente · archivo"],["x-ascii","Agrupar","225 bytes","MSB primero"],["x-leer","Comparar","0 errores","byte a byte"]];
  const textos=[
    ["Del paquete se conservan los n_bits = 1800 bits de datos; los 184 de relleno se descartan.","n_bits separa el mensaje del relleno.","<code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace.despaquetizar</code>)."],
    ["Se hace XOR con la misma secuencia CCSDS-255, reiniciada al comienzo del archivo: se deshace el aleatorizador de fuente. El whitening de la trama ya se quitó antes del CRC.","XOR con la misma secuencia deshace el aleatorizado del TX; son dos capas y cada una se deshace en su lugar.","<code>src/cda/fuente/cadena.py</code> (<code>bits_a_texto</code>)."],
    ["Los bits se agrupan de a 8, con el más significativo primero: 225 bytes ASCII.","es el orden con que se serializaron.","<code>src/cda/fuente/cadena.py</code> (<code>bits_a_texto</code>)."],
    ["El archivo recuperado se compara con el original: 0 bits distintos de 1800, texto idéntico, en el banco y en el emulador.","la comparación es directa porque se conoce el archivo transmitido.",MAN_REC]
  ][paso];
  let visual;
  if(paso<2)visual=graph("Bit","Valor",[series(paso===0?"Bits recibidos":"Bits recibidos",colors.hw,sdrOndaBits(canal.slice(0,16),paso===0?u:1,1.5)),
    ...(paso===1?[series("Secuencia CCSDS-255",colors.modelo,sdrOndaBits(pn.slice(0,16),u)),series("Bits del texto",colors.sim,sdrOndaBits(plano.slice(0,16),u,-1.5))]:[]),sdrEjes(0,16,-1.6,2.6)]);
  else{const lin=MAN_TEXTO.split("\n").filter(Boolean),ver=Math.max(1,Math.ceil(u*lin.length));
    visual=tarjeta(`<pre>${sdrEsc(lin.slice(0,ver).join("\n"))}</pre>`)+(paso===3?tabla(["","Banco (aire)","Emulador"],[["Bits comparados","1800","1800"],["Errores","0","0"],["Texto igual","sí","sí"]]):"");}
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+sdrNota("Texto recuperado en el ensayo por aire del 14/12/2026 (TX −10 dB).");
}

// Ida (escenario texto): una sola secuencia de pasos por ficha, con la cadena Manchester.
const MAN_F_ENLACE="<code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace.despaquetizar</code>).";
const sdrVistasMan={
  0:[["Del archivo a los bits",4,sdrTextoMan,SDR_CUADROS_TEXTO]],
  2:[["Armar el paquete",5,sdrPaqueteMan]],
  3:[["Armar la trama Manchester",3,sdrTramaMan,SDR_CUADROS_TRAMA_MAN]],
  15:[["De bits a la señal del TX",7,sdrOndaMan,SDR_CUADROS_ONDA_MAN]],
  10:[["Canal real",6,sdrCanalRealMan,SDR_CUADROS_CANAL_MAN]],
  1:[["Canal emulado",6,sdrCanalEmuladoMan,SDR_CUADROS_CANAL_MAN]],
  20:[["Real frente a emulado",4,sdrRealVsEmuladoMan,SDR_CUADROS_COMPARA_MAN]],
  4:[["Sincronización Manchester",8,sdrSincronizacionMan,SDR_CUADROS_MAN]],
  16:[["Decidir el bit",6,sdrDecisionMan,SDR_CUADROS_DECISION_MAN]],
  18:[["Eᵦ/N₀ por potencia",5,sdrPotenciaMan,SDR_CUADROS_POTENCIA_MAN]],
  19:[["Curva de BER",4,sdrCurvaBERMan,SDR_CUADROS_BER_MAN]],
  6:[["Contar tramas y errores",3,sdrEnsayoMan,[30,30,30]]],
  11:[["Leer el paquete",2,sdrLeerPaqueteMan,[40,40]]],
  12:[["Verificar una copia",4,p=>sdrVerificar(p,"<code>src/cda/sdr/enlace.py</code> (CRC-16/CCITT-FALSE).")]],
  13:[["Repetir hasta tener el paquete",5,sdrRecuperacionMan,SDR_CUADROS_RECUP_MAN]],
  23:[["Texto recuperado",4,sdrTextoRecuperadoMan,SDR_CUADROS_ARCHIVO_MAN]]
};
const sdrBloquesActivos={
  2:[["Armar el paquete",5,sdrArmarPaquete],["Por qué cada tamaño",1,sdrPorQueCampos],["Tamaño del paquete",1,sdrTamanoPaquete]],
  3:[["Armar la trama",6,p=>isMan()?sdrConstruirTrama(Math.min(p,3)):sdrArmarTrama(p)],["Por qué cada tamaño",1,sdrPorQueTrama]],
  7:[["Colas entre tramas",1,()=>guard()],["Barrido de guarda",1,sdrBarridoGuarda]],
  8:[["Tramas en una lectura",8,sdrTramasLectura]],
  4:[["Sincronización",7,sdrSincronizacion,SDR_CUADROS_SYNC]],
  5:[["CFO fino y fase",4,p=>p<3?sdrLTF(p,"frecuencia"):sdrLTF(0,"fase")]],
  1:[["Canal emulado",7,sdrCanalEmulado]],
  10:[["Canal real",6,sdrCanalReal]],
  20:[["Real frente a emulado",5,sdrRealVsEmulado]],
  6:[["Contar tramas y errores",3,sdrEnsayo]],
  11:[["Leer el paquete",5,sdrLeerPaquete],["Por qué cada tamaño",1,sdrPorQueCampos]],
  12:[["Verificar una copia paso a paso",4,sdrVerificar],["Cambiar el campo alterado",1,()=>crcDemo()]],
  13:[["Paquetes que llegan y copias repetidas",3,sdrRecuperacion],["Lectura manual del lote",1,()=>lotes()]],
  14:[["Cómo avanza el transmisor",6,sdrConfirmacion]],
  15:[["De símbolos a cuentas",5,sdrOnda],["Por qué cada valor",1,sdrPorQueOnda],["Span del RRC",1,sdrSpanRRC]],
  16:[["Observación y decisión",14,sdrDecision],["Reloj de decisión QPSK",7,sdrReloj],["Vector de error y energía",1,()=>evm()]],
  21:[["Tasa de símbolos y duración",3,sdrDuracion]],
  22:[["Bajar la portadora y seguir la fase",4,sdrIda],["Encontrar idle + ASM",81,sdrMarcador],["Tomar las dos mitades",8,sdrDecision]]
};
let sdrPasoVista=0;
function controlesDeEscena(){
  if(typeof SDR_CAP_TASA!=="undefined"&&(cap===SDR_CAP_TASA||(cap===14&&!isMan()))) return controls(sdrSelect("casoTasa","Caso de prueba",SDR_CASOS_TASA[isMan()?"man":"qpsk"].map((c,i)=>[i,c[0]])));
  if(!isMan()&&(cap===16||cap===17)) return controls(sdrSelect("ebn0Dec","Eᵦ/N₀ del ejemplo [dB]",[[4,"4"],[6,"6"],[10,"10"],[17.5,"17,5 (banco)"]]));
  if((cap===2||cap===11||cap===12)&&sdrPasoVista===0) return controls(
    sdrSelect("mensaje","Mensaje [bits]",[[1800,"1800"],[2000,"2000"],[4000,"4000"]]),
    sdrSelect("bloque","Bloque [bits]",[[768,"768"],[1024,"1024"],[2048,"2048"]]));
  if(isMan()&&(cap===4||cap===16)) return controls(
    sdrSelect("cfoMan","Corrimiento del ejemplo",[[0.17,"0,17 Hz (banco)"],[20000,"+20 kHz"],[-60000,"−60 kHz"],[120000,"+120 kHz"]]),
    sdrSelect("ebn0Man","Eᵦ/N₀ del ejemplo [dB]",[[40,"40"],[20,"20"],[8,"8"],[4,"4"]]));
  if(isMan()&&cap===15) return sdrPasoVista===0?controls(sdrSelect("bo","Backoff [dB]",[[0,"0"],[-3,"−3"],[-6,"−6"]])):"";
  if(cap===4||cap===5) return controls(
    sdrSelect("cfo","CFO del ejemplo [Hz]",[[-80000,"−80 000"],[-40000,"−40 000"],[-2,"−2 (banco)"],[40000,"+40 000"],[80000,"+80 000"]]),
    sdrSelect("ruido","Ruido del ejemplo",[[0,"Sin ruido"],[8,"Bajo"],[30,"Medio"],[60,"Alto"]]));
  if((cap===3&&sdrPasoVista===0)||(cap===22&&sub===4&&sdrPasoVista===0))return controls(sdrSelect("bloque","Bloque [bits]",[[768,"768"],[1024,"1024"],[2048,"2048"]]));
  if(cap===8) return controls(isMan()?sdrSelect("buferMan","Búfer RX [muestras]",[[262144,"2¹⁸"],[524288,"2¹⁹"]]):
    sdrSelect("bloque","Bloque [bits]",[[768,"768"],[1024,"1024"],[2048,"2048"]])+sdrSelect("bufer","Búfer RX [muestras]",[[16384,"16 384"],[32768,"32 768"]]));
  if(cap===15&&sub===1) return controls(sdrSelect("escala","Pico a la salida del RRC",[[.8,"0,8"],[1.25,"1,25"],[1.5,"1,5"]]),
    sdrSelect("bo","Backoff [dB]",[[0,"0"],[-3,"−3"],[-6,"−6"]]));
  if(cap===15&&sub===2) return controls(sdrSelect("txdb","Ganancia TX [dB]",[[-40,"−40"],[-20,"−20"],[-10,"−10"],[0,"0"]]),
    sdrSelect("bo","Backoff [dB]",[[0,"0"],[-3,"−3"],[-6,"−6"]]));
  if(cap===15&&sub===0&&sdrPasoVista===0) return controls(sdrSelect("bo","Backoff [dB]",[[0,"0"],[-3,"−3"],[-6,"−6"]]),
    sdrSelect("span",isMan()?"Span [mitades]":"Span [símbolos]",[[4,"4"],[6,"6"],[10,"10"]]));
  if(cap===22&&sub!==4&&sdrPasoVista===0) return controls(
    sdrSelect("portadora","FI [kHz]",[[0,"0"],[200,"200"]]),
    sdrSelect("fase","Fase [°]",[[-45,"−45"],[0,"0"],[25,"+25"],[45,"+45"]]),
    sdrSelect("bitManchester","Bit",[[0,"0"],[1,"1"]]));
  return "";
}
function vistaAnimadaSDR(){
  // Las fichas especializadas que contienen resultados conservan su propio gráfico.
  if((cap===22&&[2,3].includes(sub))||(cap===21&&sub===0)){sdrActual=null;return null;}
  const vistas=isMan()&&sdrVistasMan[cap]&&cap!==22?(sub===0?sdrVistasMan[cap]:null):
    cap===22&&sub===4?[["Armar la trama Manchester",4,sdrConstruirTrama],sdrBloquesActivos[22][1]]:
    cap===16&&isMan()?sdrBloquesActivos[16].filter((_,i)=>i!==1):
    cap===15&&sub>=1?(isMan()?null:SDR_TX_SECCIONES[sub]):
    (cap===1||cap===10||cap===20)&&isMan()?null:
    cap===15&&isMan()?sdrBloquesActivos[15].slice(0,1):sdrBloquesActivos[cap];
  if(!vistas){sdrActual=null;return null;}
  const clave=cap+":"+sub;
  const claveCambiada=clave!==sdrClave;
  if(claveCambiada){sdrClave=clave;sdrPasoVista=0;sdrTick=0;}
  if(state.mode!==sdrControles.modoPaquete){
    sdrControles.modoPaquete=state.mode;sdrControles.bloque=isMan()?2048:1024;sdrControles.mensaje=isMan()?1800:2000;
  }
  // Mantener los controles de polígonos y tablas de potencia en sus subfichas.
  sdrActual=vistas[sdrPasoVista]??vistas[0];
  return (vistas.length>1?controls(...vistas.map(([nombre],i)=>
    `<button type="button" data-sdr-vista="${i}" aria-pressed="${i===sdrPasoVista}">${nombre}</button>`)):"")+
    controlesDeEscena()+`<div class="controls" id="sdrAnimBar" ${sdrActual[1]===1?"hidden":""}>
      <button type="button" id="sdrAnimPlay">Pausar</button><button type="button" id="sdrAnimPaso">Paso →</button>
      <label for="sdrAnimCursor">Posición</label><input type="range" id="sdrAnimCursor" min="0" max="${sdrActual[1]-1}" value="${sdrTick}">
      <output id="sdrAnimCuenta"></output>
    </div><div id="sdrEscena"></div>`;
}
let sdrEscenaPrevia=null,sdrHTMLPrevio="";
function actualizarEscenaSDR(){
  const escena=$("sdrEscena");
  if(!escena||!sdrActual)return;
  graficas.length=0;
  const [nombre,,pintar]=sdrActual;
  const n=pasosDeEscena();
  const [pasoActual,cuadro]=sdrTickAPaso(sdrTick%n);
  // Solo se reemplaza el HTML si cambió: entre cuadros de un mismo paso suele cambiar solo el dibujo de los gráficos,
  // y así los canvas y los reproductores de audio no se destruyen en cada cuadro (evita el parpadeo).
  const html=sdrActual[3]?pintar(pasoActual,cuadro):pintar(sdrTick%n);
  if(escena!==sdrEscenaPrevia||html!==sdrHTMLPrevio){escena.innerHTML=html;sdrEscenaPrevia=escena;sdrHTMLPrevio=html;}
  $("sdrAnimBar").hidden=n<2;
  $("sdrAnimCursor").max=n-1;
  $("sdrAnimCursor").value=sdrTick%n;
  $("sdrAnimCuenta").textContent=sdrActual[3]?`${nombre} · paso ${pasoActual+1}/${sdrActual[3].length}`:`${nombre} · ${sdrTick%n+1}/${n}`;
  $("sdrAnimPlay").textContent=sdrTimer?"Pausar":"Reproducir";
  draw();
}
function pasosDeEscena(){
  const m=sdrActual[3];
  return m?m.reduce((a,b)=>a+b,0):sdrActual[1];
}
// Vistas con cuadros: el cursor recorre cuadros y cada paso tiene su propia animación.
function sdrTickAPaso(t){
  const m=sdrActual[3];if(!m)return [t,0];
  let p=0;while(p<m.length-1&&t>=m[p]){t-=m[p];p++;}
  return [p,Math.min(t,m[p]-1)];
}
const sdrPasoATick=p=>sdrActual[3]?sdrActual[3].slice(0,p).reduce((a,b)=>a+b,0):p;
function pararAnimacionSDR(){
  clearInterval(sdrTimer);sdrTimer=0;
}
function iniciarAnimacionSDR(){
  if(sdrTimer||!sdrActual||sdrActual[1]<2)return;
  // Al llegar al final la reproducción se pausa; si se pide reproducir desde el final, vuelve a empezar.
  if(sdrTick%pasosDeEscena()>=pasosDeEscena()-1)sdrTick=0;
  sdrTimer=setInterval(()=>{
    sdrTick=Math.min(sdrTick+1,pasosDeEscena()-1);
    if(sdrTick>=pasosDeEscena()-1)pararAnimacionSDR();
    actualizarEscenaSDR();
  },sdrActual[3]?70:sdrActual[1]>100?55:sdrActual[1]>25?190:850);
}
function prepararAnimacionSDR(){
  pararAnimacionSDR();
  if(!$("sdrEscena"))return;
  if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches)iniciarAnimacionSDR();
  actualizarEscenaSDR();
  $("sdrAnimPlay").onclick=()=>{if(sdrTimer)pararAnimacionSDR();else iniciarAnimacionSDR();actualizarEscenaSDR();};
  $("sdrAnimPaso").onclick=()=>{pararAnimacionSDR();
    sdrTick=sdrActual[3]?sdrPasoATick((sdrTickAPaso(sdrTick)[0]+1)%sdrActual[3].length):(sdrTick+1)%pasosDeEscena();actualizarEscenaSDR();};
  $("sdrAnimCursor").oninput=e=>{pararAnimacionSDR();sdrTick=Number(e.target.value);actualizarEscenaSDR();};
  // Pulsar un campo del diagrama lleva el cursor al paso en que ese campo se agrega o se usa.
  const irAlPaso=el=>{
    pararAnimacionSDR();sdrTick=sdrPasoATick(Number(el.dataset.sdrPaso));actualizarEscenaSDR();
    $("sdrEscena").querySelector(`[data-sdr-clave="${el.dataset.sdrClave}"]`)?.focus({preventScroll:true});
  };
  $("sdrEscena").onclick=e=>{const el=e.target.closest("[data-sdr-paso]");if(el)irAlPaso(el);};
  $("sdrEscena").onkeydown=e=>{const el=e.target.closest("[data-sdr-paso]");if(el&&(e.key==="Enter"||e.key===" ")){e.preventDefault();irAlPaso(el);}};
  $("demo").querySelectorAll("[data-sdr-vista]").forEach(b=>b.onclick=()=>{
    sdrPasoVista=+b.dataset.sdrVista;sdrTick=0;render();
    $("demo").querySelector('[data-sdr-vista][aria-pressed="true"]')?.focus();
  });
  $("demo").querySelectorAll("[data-sdr-exp]").forEach(s=>s.onchange=()=>{
    sdrControles[s.dataset.sdrExp]=Number(s.value);
    sdrTick%=pasosDeEscena();
    actualizarEscenaSDR();
  });
}
// El recorrido 3D pide ir a una vista y un paso al pulsar una subparte del bloque.
window.addEventListener("message",e=>{
  const pedido=e.source===parent&&e.data&&e.data.sdrIr;
  if(!pedido||!sdrActual)return;
  if(Number.isInteger(pedido.vista)&&pedido.vista!==sdrPasoVista&&pedido.vista<(sdrBloquesActivos[cap]?.length??0)){
    sdrPasoVista=pedido.vista;sdrTick=0;render();
  }
  if(Number.isInteger(pedido.paso)){
    pararAnimacionSDR();sdrTick=Math.min(sdrPasoATick(pedido.paso),pasosDeEscena()-1);actualizarEscenaSDR();
  }
});
