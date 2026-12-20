// CRC y recuperación · Tasa efectiva: del archivo a los paquetes, las tramas mínimas, las lecturas que hicieron falta y la tasa útil,
// para cada ensayo de recuperación. Fuentes: src/cda/sdr/enlace.py (CapaEnlace, Enlace.enviar), src/cda/sdr/parametros.py, src/cda/sdr/pluto.py, src/cda/sdr/aire.py
// y presentacion/registros/recuperado/*/resumen.json.

RECORRIDO_SDR.capitulos.push({titulo:"Recepción cíclica y tasa efectiva — Cuántas tramas y cuánto tiempo hizo falta",bloques:[{titulo:"",tablas:[]}]});
const SDR_CAP_TASA=RECORRIDO_SDR.capitulos.length-1;
const SDR_CUADROS_TASA=[40,40,90,40,60,40,40];
// En la ida el paquete, la duración de la trama y la lectura de 2¹⁹ ya se ven en sus fichas: quedan 4 pasos.
const SDR_PASOS_TASA_MAN=[2,3,4,6], SDR_CUADROS_TASA_MAN=[90,40,60,40];

// Enlaces: datos útiles por paquete = payload − cabecera (seq, total, n_bits: 3 × 16) − CRC 16.
const SDR_ENLACE_TASA={
  qpsk:{nombre:"QPSK",payload:1024,datos:960,lote:8,fs:8.192e6,muestrasTrama:(32+64+512+64)*8,rb:2.048e6,
    trama:"STF 32 + LTF 64 + datos 512 + GAP 64 = 672 símbolos × 8 muestras",fuenteTrama:"<code>src/cda/sdr/parametros.py</code>, <code>ParametrosQPSK</code> (fs 8,192 MS/s, sps 8)",
    buffer:"2¹⁵ = 32 768 muestras (<code>src/cda/sdr/aire.py</code>, <code>RX_BUFFER_AUDIO</code>)"},
  man:{nombre:"Manchester",payload:2048,datos:1984,lote:8,fs:2.56e6,muestrasTrama:(64+24+2048)*80,rb:32e3,
    trama:"idle 64 + ASM 24 + paquete 2048 = 2136 bits × 80 muestras",fuenteTrama:"<code>src/cda/sdr/parametros.py</code>, <code>ParametrosManchester</code> (fs 2,56 MS/s, 80 muestras por bit)",
    buffer:"2¹⁹ = 524 288 muestras (<code>src/cda/sdr/pluto.py</code>: la menor potencia de 2 ≥ 2 tramas)"}
};
const SDR_CASOS_TASA={
  qpsk:[
    ["Audio 10 s · banco",2560000,2667,675,2,30.918,32768,"20261214_214900_audio_hw"],
    ["Audio 10 s · emulador",2560000,2667,1057,7,27.828,32768,"comparacion_audio_10s/20261216_184629_audio_sim-medido"],
    ["Audio completo · banco",38412784,40014,10506,72,501.216,32768,"20261214_214944_audio_hw"],
    ["Audio completo · emulador",38412784,40014,15690,106,371.789,32768,"comparacion_audio_completo/20261216_184628_audio_sim-medido"]],
  man:[
    ["Texto · banco",1800,1,1,0,1.218,524288,"20261214_214850_texto_hw"],
    ["Texto · emulador",1800,1,1,0,0.551,524288,"comparacion_texto/20261216_190535_texto_sim-medido"]]
};
sdrControles.casoTasa??=0;

const sdrPl=(n,s,p=s+"s")=>`${sdrMiles(n)} ${n===1?s:p}`;
const sdrTasaTxt=v=>v>=1e6?`${num(v/1e6,2)} Mbit/s`:v>=1e3?`${num(v/1e3,1)} kbit/s`:`${num(v,0)} bit/s`;
const sdrSeg=s=>s>=1?`${num(s,s>=100?0:2)} s`:s>=1e-3?`${num(s*1e3,s>=.1?1:2)} ms`:`${num(s*1e6,1)} µs`;

function sdrCasoTasa(i){
  const e=SDR_ENLACE_TASA[isMan()?"man":"qpsk"], c=SDR_CASOS_TASA[isMan()?"man":"qpsk"];
  const [nombre,bits,paquetes,lecturas,crc,seg,buf,carpeta]=c[Math.min(i,c.length-1)];
  const T=e.muestrasTrama/e.fs, lotes=Math.ceil(paquetes/e.lote), tramasLeidas=lecturas*buf/e.muestrasTrama;
  return {e,nombre,bits,paquetes,lecturas,crc,seg,buf,carpeta,T,lotes,tramasLeidas,
    relleno:paquetes*e.datos-bits,aire:paquetes*T,tasaIdeal:e.datos/T,tasa:bits/seg,eficiencia:paquetes/tramasLeidas,porLote:seg/lotes};
}

function sdrTasaEfectiva(pasoVista,f=0){
  const man=isMan(), paso=man?SDR_PASOS_TASA_MAN[pasoVista]:pasoVista;
  const C=sdrCasoTasa(sdrControles.casoTasa), e=C.e, u=f/((man?SDR_CUADROS_TASA_MAN[pasoVista]:SDR_CUADROS_TASA[paso])-1);
  const etapas=[["t-paq","Paquetizar",`${sdrMiles(C.paquetes)} paq.`,`de ${sdrMiles(e.datos)} bits`],
    ["t-lote","Agrupar",man?"1 lote":`${sdrMiles(C.lotes)} lotes`,`de ${e.lote} paquetes`],
    ["t-ciclo","Recibir en ciclo",man?"1 lectura":"lote 1","CRC y repetidas"],
    ["t-trama","Mínimo",sdrMiles(C.paquetes),`${sdrSeg(C.aire)} al aire`],
    man?["t-leer","Leer",`${sdrMiles(C.lecturas)} lect.`,sdrSeg(C.seg)]:["t-leer","Leer",`${sdrMiles(C.lecturas)} lect.`,`${sdrMiles(Math.round(C.tramasLeidas))} tramas`],
    ["t-tiempo","Tiempo",sdrSeg(C.seg),man?"una lectura":`${sdrSeg(C.porLote)} por lote`],
    ["t-tasa","Tasa efectiva",sdrTasaTxt(C.tasa),`ideal ${sdrTasaTxt(C.tasaIdeal)}`]];
  const fuenteCaso=`<code>presentacion/registros/recuperado/${C.carpeta}/resumen.json</code>`;
  const cuenta=filas=>tabla(["Cálculo","Valores","Resultado"],filas);
  let visual="", textos;
  if(paso===0){
    textos=[`El archivo de ${sdrMiles(C.bits)} bits ${C.paquetes===1?`entra en un solo paquete, que admite ${sdrMiles(e.datos)} bits de datos; el resto se completa con ceros. El paquete lleva`:`se corta en tramos de ${sdrMiles(e.datos)} bits de datos. Cada tramo lleva`} una cabecera de 48 bits (secuencia, total y n_bits) y un CRC-16: ${sdrMiles(e.datos)} + 64 = ${sdrMiles(e.payload)} bits por paquete.`,
      "la cabecera deja que el receptor ordene los paquetes y sepa cuándo terminó; el CRC le dice si una copia llegó sana. Son 64 bits de cada "+sdrMiles(e.payload)+`, un ${num(6400/e.payload,1)} % del paquete.`,
      `<code>src/cda/sdr/enlace.py</code>, <code>CapaEnlace.paquetizar</code>; bits del ensayo: ${fuenteCaso}.`];
    visual=cuenta([["paquetes = ⌈bits / datos⌉",`⌈${sdrMiles(C.bits)} / ${sdrMiles(e.datos)}⌉`,sdrMiles(C.paquetes)],
      ["relleno del último",`${sdrMiles(C.paquetes)} × ${sdrMiles(e.datos)} − ${sdrMiles(C.bits)}`,`${sdrMiles(C.relleno)} bits`],
      ["bits al aire por paquete",`${sdrMiles(e.datos)} + 48 + 16`,`${sdrMiles(e.payload)}`]]);
  }else if(paso===1){
    textos=man?["El texto entra en un solo paquete. El transmisor lo repite sin pausa en el buffer cíclico hasta que el receptor tiene una copia con CRC válido.",
        "con un solo paquete no hay nada que agrupar: alcanza con leer hasta encontrar una copia buena.",
        "<code>src/cda/sdr/enlace.py</code>, <code>Enlace.enviar</code>."]:
      [`Los paquetes se cargan de a ${e.lote} en el buffer cíclico del transmisor: ${sdrMiles(C.paquetes)} / ${e.lote} → ${sdrMiles(C.lotes)} lotes. El TX repite el lote hasta que el receptor tiene los ${e.lote} con CRC válido; recién ahí carga el siguiente.`,
        "cambiar lo que transmite el Pluto exige destruir y volver a cargar el buffer, y eso cuesta tiempo de host. Agrupar 8 paquetes reparte ese costo; repetir el lote reemplaza las retransmisiones: no hay canal de vuelta, así que el receptor simplemente espera la siguiente copia.",
        "<code>src/cda/sdr/enlace.py</code>, <code>Enlace</code> (<code>tramas_por_lote = 8</code>, hasta 100 lecturas por lote)."];
    const n=man?1:Math.min(C.lotes,48), hechos=Math.round(u*n);
    visual=tarjeta(`<div class="sdr-lotes">${Array.from({length:n},(_,k)=>`<i class="${k<hechos?"ok":""}"></i>`).join("")}${!man&&C.lotes>n?`<span>… ${sdrMiles(C.lotes-n)} lotes más</span>`:""}</div>`)+
      cuenta([man?["lotes","1 paquete","1"]:["lotes = ⌈paquetes / 8⌉",`⌈${sdrMiles(C.paquetes)} / 8⌉`,sdrMiles(C.lotes)]]);
  }else if(paso===2){
    [visual,textos]=sdrCicloRX(C,u,fuenteCaso);
  }else if(paso===3&&man){
    textos=[`Como mínimo hace falta una trama: el paquete entero ocupa ${sdrSeg(C.T)} de aire (la duración sale de Forma de onda).`,
      `es el límite del enlace si la primera trama llegara bien y el host no demorara nada: ${sdrMiles(e.datos)} bits útiles cada ${sdrSeg(C.T)}, ${sdrTasaTxt(C.tasaIdeal)}. Por debajo de los ${sdrTasaTxt(e.rb)} de la tasa de símbolo por la cabecera, el CRC, el idle y el ASM.`,
      `${e.fuenteTrama}.`];
    visual=cuenta([["tiempo de aire mínimo","1 trama",sdrSeg(C.T)],["tasa ideal",`${sdrMiles(e.datos)} / ${sdrSeg(C.T)}`,sdrTasaTxt(C.tasaIdeal)]]);
  }else if(paso===4&&man){
    const aireLect=C.lecturas*C.buf/e.fs;
    textos=[`El receptor hizo ${sdrPl(C.lecturas,"lectura")} y la primera copia entera pasó el CRC: ${sdrPl(C.crc,"copia")} con CRC fallido. La transferencia completa llevó ${sdrSeg(C.seg)}; de ese tiempo, solo ${sdrSeg(aireLect)} son muestras leídas.`,
      "no hizo falta repetir. El resto del tiempo es trabajo del host: configurar el Pluto, cargar el buffer y demodular en Python.",
      `${fuenteCaso} (<code>lecturas</code>, <code>crc_fallidos</code>, <code>segundos</code>).`];
    visual=cuenta([["tiempo total","medido",sdrSeg(C.seg)],["muestras leídas",`${sdrMiles(C.lecturas)} × ${sdrMiles(C.buf)} / ${num(e.fs/1e6,3)} MS/s`,sdrSeg(aireLect)],
      ["host y configuración",`${sdrSeg(C.seg)} − ${sdrSeg(aireLect)}`,sdrSeg(C.seg-aireLect)],["CRC fallidos","copias descartadas",sdrMiles(C.crc)]]);
  }else if(paso===3){
    textos=[`Como mínimo hace falta una trama por paquete: ${sdrPl(C.paquetes,"trama")}. Cada trama dura ${sdrSeg(C.T)} (${e.trama} a ${num(e.fs/1e6,3)} MS/s), así que el archivo ocupa ${sdrSeg(C.aire)} de aire.`,
      `es el límite del enlace si cada trama llegara bien a la primera y el host no demorara nada: ${sdrMiles(e.datos)} bits útiles cada ${sdrSeg(C.T)}, ${sdrTasaTxt(C.tasaIdeal)}. Por debajo de los ${sdrTasaTxt(e.rb)} de la tasa de símbolo por la cabecera, el CRC${man?", el idle y el ASM":", el preámbulo y el GAP"}.`,
      `${e.fuenteTrama}.`];
    visual=cuenta([["duración de trama T",`${sdrMiles(e.muestrasTrama)} / ${num(e.fs/1e6,3)} MS/s`,sdrSeg(C.T)],
      ["tramas mínimas","= paquetes",sdrMiles(C.paquetes)],["tiempo de aire mínimo",`${sdrMiles(C.paquetes)} × ${sdrSeg(C.T)}`,sdrSeg(C.aire)],
      ["tasa ideal",`${sdrMiles(e.datos)} / ${sdrSeg(C.T)}`,sdrTasaTxt(C.tasaIdeal)]]);
  }else if(paso===4){
    textos=[man?`El receptor hizo ${sdrPl(C.lecturas,"lectura")} de ${sdrMiles(C.buf)} muestras, unos ${num(C.tramasLeidas,1)} períodos de trama, y la primera copia entera pasó el CRC. Hubo ${sdrPl(C.crc,"copia")} con CRC fallido.`:`El receptor hizo ${sdrMiles(C.lecturas)} lecturas de ${sdrMiles(C.buf)} muestras: ${sdrMiles(Math.round(C.tramasLeidas))} períodos de trama leídos para juntar ${sdrMiles(C.paquetes)} paquetes. Se aprovechó el ${num(100*Math.min(1,C.eficiencia),1)} %. Hubo ${sdrMiles(C.crc)} copias con CRC fallido, que se descartaron.`,
      man?"una lectura de 2¹⁹ muestras trae al menos una trama entera, y la primera copia llegó sana: no hizo falta repetir.":
        "una lectura de 2¹⁵ muestras cubre unas 6 tramas, pero las tramas cortadas en los bordes de la lectura no se pueden demodular y un lote se da por cerrado recién cuando están sus 8 paquetes, aunque eso exija una lectura más. El CRC solo descarta copias: como el lote se repite, una copia mala se reemplaza por la siguiente.",
      `${fuenteCaso} (<code>lecturas</code>, <code>crc_fallidos</code>); buffer: ${e.buffer}.`];
    const vistos=Math.round(u*C.paquetes);
    visual=tarjeta(`<div class="sdr-progreso"><span>Paquetes válidos</span><div><b style="width:${100*u}%"></b></div><code>${sdrMiles(vistos)} / ${sdrMiles(C.paquetes)}</code></div>`)+
      cuenta([["tramas leídas",`${sdrMiles(C.lecturas)} × ${sdrMiles(C.buf)} / ${sdrMiles(e.muestrasTrama)}`,sdrMiles(Math.round(C.tramasLeidas))],
        ["aprovechamiento",`${sdrMiles(C.paquetes)} / ${sdrMiles(Math.round(C.tramasLeidas))}`,`${num(100*Math.min(1,C.eficiencia),1)} %`],
        ["CRC fallidos","copias descartadas",sdrMiles(C.crc)]]);
  }else if(paso===5){
    const aireLect=C.lecturas*C.buf/e.fs;
    textos=[`La transferencia completa llevó ${sdrSeg(C.seg)}. De ese tiempo, solo ${sdrSeg(aireLect)} son muestras leídas: el resto es trabajo del host.`,
      man?"una lectura de 2¹⁹ muestras dura 205 ms; el resto es configurar el Pluto, cargar el buffer y demodular en Python.":
        `cada lote cuesta ${sdrSeg(C.porLote)}: destruir y cargar el buffer del TX, descartar lecturas viejas del RX, leer y demodular en Python. Las ${num(C.lecturas/C.lotes,1)} lecturas por lote suman apenas ${sdrSeg(aireLect/C.lotes)}.`,
      `${fuenteCaso} (<code>segundos</code>); <code>Enlace.transmitir_lote</code> en <code>src/cda/sdr/enlace.py</code>.`];
    visual=cuenta([["tiempo total","medido",sdrSeg(C.seg)],["muestras leídas",`${sdrMiles(C.lecturas)} × ${sdrMiles(C.buf)} / ${num(e.fs/1e6,3)} MS/s`,sdrSeg(aireLect)],
      man?["host y configuración",`${sdrSeg(C.seg)} − ${sdrSeg(aireLect)}`,sdrSeg(C.seg-aireLect)]:["tiempo por lote",`${sdrSeg(C.seg)} / ${sdrMiles(C.lotes)}`,sdrSeg(C.porLote)]]);
  }else{
    textos=[`Tasa efectiva = bits útiles / tiempo = ${sdrMiles(C.bits)} / ${sdrSeg(C.seg)} = ${sdrTasaTxt(C.tasa)}, el ${num(100*C.tasa/C.tasaIdeal,1)} % de la ideal (${sdrTasaTxt(C.tasaIdeal)}).`,
      man?"el texto es tan corto que el tiempo fijo de configurar y leer domina: la tasa efectiva habla del arranque, no del enlace.":
        "el cuello de botella es el host, no el radio: el enlace podría entregar casi 20 veces más. Por eso el emulador, que no espera al USB ni al Pluto, sale más rápido aunque lea más tramas.",
      `${fuenteCaso} (<code>bits_utiles_por_s</code>); tasa ideal del paso ${man?2:4}.`];
    const todos=SDR_CASOS_TASA[man?"man":"qpsk"].map((_,i)=>sdrCasoTasa(i));
    visual=tabla(["Caso","Paquetes","Lecturas","CRC mal","Tiempo","Tasa"],todos.map(k=>[k.nombre===C.nombre?`<b>${k.nombre}</b>`:k.nombre,sdrMiles(k.paquetes),sdrMiles(k.lecturas),sdrMiles(k.crc),sdrSeg(k.seg),sdrTasaTxt(k.tasa)]));
  }
  return sdrFilaPasos(man?SDR_PASOS_TASA_MAN.map(i=>etapas[i]):etapas,pasoVista,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota(`Caso: ${C.nombre}. ${man?"Manchester, 32 kbit/s, TX −10 dB.":"QPSK, 2,048 Mbit/s, TX −10 dB, RX 60 dB."} Los valores salen del resumen del ensayo; la duración de trama, de los parámetros del enlace.`);
}

// Recepción cíclica de un lote: el TX repite el lote sin pausa; cada lectura del RX cae en cualquier punto del ciclo.
// Solo se demodulan las tramas enteras dentro de la ventana; las cortadas en los bordes se pierden y llegan en otra vuelta.
function sdrCicloRX(C,u,fuenteCaso){
  const e=C.e, man=isMan(), n=man?1:e.lote, L=C.buf/e.muestrasTrama;
  // Lecturas deterministas: arranque en cualquier punto y un hueco de host entre lecturas (en tramas).
  // Cada trama entera de una lectura termina en uno de tres estados: nueva (se guarda), repetida (su secuencia ya estaba) o
  // CRC fallido (se descarta). En QPSK se marca una copia fallida en la primera lectura, como las que contó el ensayo.
  const lect=[];let s=.35+(sdrDato(3,41)+1)*.3;const tiene=new Set();
  while(tiene.size<n&&lect.length<6){
    const ini=s, tramas=[];
    for(let k=Math.ceil(ini);k+1<=ini+L+1e-9;k++){
      const falla=!man&&lect.length===0&&tramas.length===1;
      const estado=falla?"crc":tiene.has(k%n)?"dup":"ok";if(estado==="ok")tiene.add(k%n);tramas.push({k,estado});
    }
    lect.push({ini,fin:ini+L,tramas});s=ini+L+(man?0:2.4+(sdrDato(lect.length,43)+1)*1.6);
  }
  const slots=Math.max(man?6:24,Math.ceil(lect[lect.length-1].fin)+1);   // la tira cubre todas las lecturas del lote
  const visibles=Math.min(lect.length,Math.floor(u*lect.length*1.0001)+1), hechas=lect.slice(0,visibles);
  const recibidos=new Set(hechas.flatMap(r=>r.tramas.filter(q=>q.estado==="ok").map(q=>q.k%n)));
  const ancho=100/slots, x=v=>`${Math.min(100,v*ancho)}%`;
  const celdas=Array.from({length:slots},(_,k)=>{let cls="";for(const r of hechas){const q=r.tramas.find(q=>q.k===k);if(q)cls=q.estado;else if(k+1>r.ini&&k<r.fin)cls=cls||"corte";}
    return `<i class="${cls}" title="paquete ${k%n}">${k%n}</i>`;}).join("");
  const ventanas=hechas.map((r,i)=>`<b style="left:${x(r.ini)};width:${x(Math.min(r.fin,slots)-r.ini)}">lectura ${i+1}</b>`).join("");
  const lote=Array.from({length:n},(_,k)=>`<i class="${recibidos.has(k)?"ok":""}">${k}</i>`).join("");
  const lista=(r,e)=>r.tramas.filter(q=>q.estado===e).map(q=>q.k%n).join(", ")||"—";
  const visual=tarjeta(`<div class="sdr-ciclo"><span>TX repite ${man?"el paquete":`el lote (paquetes 0 a ${n-1})`}</span><div class="sdr-ciclo-tx">${celdas}</div>
    <div class="sdr-ciclo-rx">${ventanas}</div><span>Paquetes del lote guardados</span><div class="sdr-ciclo-lote">${lote}</div>
    <div class="sdr-ciclo-ref"><i class="ok"></i>nueva, se guarda<i class="dup"></i>repetida, se ignora<i class="crc"></i>CRC fallido<i class="corte"></i>cortada en el borde</div></div>`)+
    tabla(["Lectura","Guardados","Repetidos","CRC fallido"],hechas.map((r,i)=>[i+1,lista(r,"ok"),lista(r,"dup"),lista(r,"crc")]));
  const completo=recibidos.size===n;
  const textos=[man?`El TX transmite el paquete una y otra vez y cada lectura empieza en cualquier punto (cuántas tramas entran en una lectura se ve al empezar la sincronización). La primera copia que pasa el CRC se guarda; las demás son repetidas.${completo?" Con esa copia, el texto está completo.":""}`:
      `El TX transmite el lote 0, 1, …, 7, 0, 1, … sin pausa. Cada lectura de 2¹⁵ muestras abarca ${num(L,1)} tramas y empieza en cualquier punto del ciclo. De cada trama entera se verifica el CRC: si pasa y su secuencia no estaba, se guarda; si ya estaba, se ignora; si falla, se descarta. Las cortadas en los bordes no se demodulan. ${completo?`Con ${hechas.length} lecturas están los ${n} paquetes y el TX pasa al lote siguiente.`:`Faltan ${n-recibidos.size} paquetes: otra lectura.`}`,
    man?"el receptor no tiene que pedir nada: como la trama se repite, si el CRC de una copia fallara, alcanza con la siguiente."
      :"no hay canal de retorno ni acuse: la repetición reemplaza a la retransmisión. La copia con CRC fallido no se pide de nuevo: la misma secuencia vuelve en la vuelta siguiente. Entre lectura y lectura el host demodula, así que la ventana siguiente cae más adelante en el ciclo y suele traer los paquetes que faltaban. Quién decide pasar al lote siguiente es la PC del banco, que controla el TX y el RX del Pluto+.",
    `<code>src/cda/sdr/enlace.py</code>, <code>Enlace.enviar</code> (un lote se cierra cuando están todos sus números de secuencia; <code>setdefault</code> guarda la primera copia válida; <code>despaquetizar</code> devuelve None si falla el CRC); <code>recibir_todas</code> solo entrega tramas completas. Lecturas ilustrativas; las del ensayo están en ${fuenteCaso}.`];
  return [visual,textos];
}

sdrBloquesActivos[SDR_CAP_TASA]=[["Recepción y tasa",7,sdrTasaEfectiva,SDR_CUADROS_TASA]];
if(typeof sdrVistasMan!=="undefined")sdrVistasMan[SDR_CAP_TASA]=[["Recepción y tasa",4,sdrTasaEfectiva,SDR_CUADROS_TASA_MAN]];

// Confirmación (retorno QPSK): cómo avanza el TX al lote siguiente sin canal de vuelta. Reemplaza la ficha estática anterior.
// Fuentes: src/cda/sdr/enlace.py (Enlace.enviar: 8 seq o 100 lecturas por lote); repetición cíclica, no ARQ.
const SDR_CUADROS_AVANCE=[40,70,40,60,50,40];
function sdrAvanceLote(paso,f=0){
  const C=sdrCasoTasa(sdrControles.casoTasa), u=f/(SDR_CUADROS_AVANCE[paso]-1);
  const etapas=[["a-cargar","Cargar","lote 1","8 paquetes"],["a-juntar","Juntar",`${Math.min(8,Math.floor((paso>1?1:u)*8.999))}/8`,"seq guardados"],
    ["a-cerrar","¿Completo?","8 seq","o 100 lecturas"],["a-avanzar","Avanzar","lote 2","la PC decide"],
    ["a-vuelta","Sin vuelta","0 ACK","por el aire"],["a-costo","Costo",`${sdrMiles(C.lotes)} avances`,`${sdrSeg(C.porLote)} c/u`]];
  // Estado de las tres estaciones y del lote en cada paso.
  const lote=paso>=3&&(paso>3||u>.5)?2:1, guardados=paso===0?0:paso===1?Math.min(8,Math.floor(u*8.999)):paso<3||lote===1?8:paso===3?Math.floor(Math.max(0,u-.6)*20):0;
  const est=[
    ["Pluto+ · TX1",paso===3&&u<.5?"destruye el buffer":`repite el lote ${lote}`,paso===3?"usb":"aire"],
    ["Pluto+ · RX1",paso===1?"lee y demodula":paso===2?"tiene los 8 seq":paso===4?"no transmite":"lee",paso===4?"nada":"aire"],
    ["PC del banco",paso===2?"lote completo":paso===3?`carga el lote ${lote}`:paso===4?"ve el TX y el RX":"espera",paso>=2&&paso<=3?"usb":""]];
  const caja=([n,s,l])=>`<div class="sdr-estacion ${l}"><b>${n}</b><span>${s}</span></div>`;
  const flecha=(t,act)=>`<div class="sdr-enlace-flecha ${act?"on":""}" style="--u:${u}">${t}</div>`;
  const diagrama=`<div class="sdr-avance">${caja(est[0])}${flecha("aire · tramas",paso<3||paso===5)}${caja(est[1])}</div>
    <div class="sdr-avance-pc">${flecha("USB",paso===3)}${caja(est[2])}${flecha("USB",paso===2)}</div>
    <div class="sdr-ciclo-lote">${Array.from({length:8},(_,k)=>`<i class="${k<guardados?"ok":""}">${k+8*(lote-1)}</i>`).join("")}</div>`;
  const textos=[
    ["La PC carga en el TX del Pluto+ los 8 paquetes del lote 1. El Pluto los transmite en loop sin intervención del host.",
      "cambiar el contenido del buffer cíclico exige destruirlo y volver a cargarlo, así que el TX no puede avanzar por su cuenta: necesita que alguien le dé el lote siguiente.",
      "<code>src/cda/sdr/enlace.py</code>, <code>Enlace.transmitir_lote</code>."],
    ["El RX lee, demodula y guarda la primera copia válida de cada secuencia. Las copias repetidas y las de CRC fallido no cambian nada.",
      "las secuencias llegan desordenadas porque cada lectura empieza en un punto cualquiera del loop; el número de secuencia es lo que permite juntarlas.",
      "<code>Enlace.enviar</code> (<code>recibidos.setdefault</code>)."],
    ["El lote se da por cerrado cuando están las 8 secuencias, o a las 100 lecturas aunque falte alguna.",
      "el tope evita quedar esperando para siempre un paquete que no llega; si se alcanza, ese paquete falta y el mensaje queda incompleto. En los ensayos por aire no hizo falta: se completaron todos los lotes.",
      `<code>Enlace.enviar</code> (<code>max_lecturas_por_lote = 100</code>); ${`<code>presentacion/registros/recuperado/${C.carpeta}/resumen.json</code>`} (<code>completo</code>).`],
    ["La misma PC que lee el RX destruye el buffer del TX y carga el lote 2. La «confirmación» es una variable en memoria del programa, no un mensaje por radio.",
      "en el banco el TX y el RX son la misma placa, controlada desde la misma PC. Por eso alcanza con que el programa sepa que el lote está completo; no hace falta transmitir un ACK.",
      "<code>Enlace.enviar</code> (bucle por lotes)."],
    ["No hay canal de vuelta: el RX nunca transmite. Esto no es un ARQ sino repetición cíclica con reensamblado por número de secuencia.",
      "en un enlace real, como Rover ⇄ orbitador, TX y RX no comparten PC: el receptor tendría que avisar por el enlace de ida qué secuencias le faltan. Ese ARQ no está implementado; con una trama por vez y confirmación se descartó justamente por no tener canal de retorno.",
      "<code>src/cda/sdr/enlace.py</code> (repetición cíclica, no ARQ)."],
    [`Cada avance cuesta tiempo de host. En ${C.nombre}: ${sdrMiles(C.lotes)} avances en ${sdrSeg(C.seg)}, ${sdrSeg(C.porLote)} por lote, aunque las tramas del lote duran ${sdrSeg(8*C.T)}.`,
      "lotes más grandes repartirían ese costo, pero cuanto más largo el loop, más espera el RX por el paquete que le falta. 8 es el valor elegido; la ficha Recepción y tasa muestra el efecto en la tasa.",
      `<code>presentacion/registros/recuperado/${C.carpeta}/resumen.json</code>; <code>tramas_por_lote = 8</code> en <code>src/cda/sdr/enlace.py</code>.`]
  ][paso];
  return sdrFilaPasos(etapas,paso,"repeat(3,minmax(0,1fr))")+tarjeta(diagrama)+sdrPasoPaquete(...textos)+
    sdrNota("Banco del proyecto: un Pluto+ en 1R1T (TX1 y RX1) controlado desde una PC. El esquema de estaciones es ilustrativo; los valores salen del ensayo elegido.");
}
sdrBloquesActivos[14]=[["Cómo avanza el transmisor",6,sdrAvanceLote,SDR_CUADROS_AVANCE]];
