// Archivo recuperado: el audio (o el texto) transmitido al lado de los recuperados en el banco y en el emulador.
// Fuentes: presentacion/registros/recuperado/*/resumen.json, presentacion/registros/recuperado/20261214_214850_texto_hw/texto_original.txt,
// presentacion/recuperacion/recuperacion-emulador.json, WAV embebidos en laboratorio-sdr-audios.js.

RECORRIDO_SDR.capitulos.push({titulo:"Archivo recuperado — Lo transmitido frente a lo recuperado",bloques:[{titulo:"",tablas:[]}]});
const SDR_CAP_ARCHIVO=RECORRIDO_SDR.capitulos.length-1;
const SDR_CUADROS_ARCHIVO=[50,50,50,50];
// texto_original.txt del ensayo por aire (225 bytes, 10 líneas).
const SDR_TEXTO_ORIGINAL="MAX_TRAVERSE_SPEED_MPS=0.04\nOBSTACLE_MARGIN_M=0.75\nMAX_SLOPE_DEG=18\nTURN_TOLERANCE_DEG=2\nPATH_REPLAN_LIMIT=3\nWHEEL_SLIP_LIMIT=0.25\nSAFE_STOP_ENABLED=TRUE\nREVERSE_ESCAPE_ENABLED=FALSE\nTERRAIN_MODE=ROCKY\nOBSTACLE_RESPONSE=STOP\n";
const SDR_REC_BANCO="presentacion/registros/recuperado/20261214_214900_audio_hw",SDR_REC_TEXTO="presentacion/registros/recuperado/20261214_214850_texto_hw";

// Muestras PCM de 16 bits de un WAV embebido (cabecera de 44 bytes), decodificadas una sola vez.
const sdrPCM={};
function sdrMuestras(clave){
  if(sdrPCM[clave])return sdrPCM[clave];
  const bin=atob(window.SDR_AUDIOS[clave]), n=(bin.length-44)>>1, v=new Int16Array(n);
  for(let i=0;i<n;i++){const lo=bin.charCodeAt(44+2*i), hi=bin.charCodeAt(45+2*i);v[i]=(hi<<8|lo)<<16>>16;}
  return sdrPCM[clave]=v;
}
// Reproductores persistentes: la escena se vuelve a dibujar en cada cuadro, así que el <audio> se crea una vez y se reubica.
const sdrReproductores={};
function sdrReproductor(clave,titulo){
  setTimeout(()=>document.querySelectorAll(`[data-sdr-audio="${clave}"]`).forEach(h=>{
    const a=sdrReproductores[clave]??=Object.assign(document.createElement("audio"),{controls:true,preload:"none",src:"data:audio/wav;base64,"+window.SDR_AUDIOS[clave]});
    a.setAttribute("aria-label",titulo);h.replaceWith(a);
  }));
  return `<div class="sdr-reproductor"><b>${titulo}</b><span data-sdr-audio="${clave}"></span></div>`;
}
// Envolvente con divisiones fijas sobre todo el archivo (calculada una vez); la animación solo revela una parte, así no tiembla.
const sdrEnvCache=new Map();
function sdrEnvolvente(v,hasta,n=240){
  if(!sdrEnvCache.has(v))sdrEnvCache.set(v,Array.from({length:n},(_,k)=>{const a=Math.floor(k*v.length/n),b=Math.floor((k+1)*v.length/n);let m=0;for(let i=a;i<b;i++)m=Math.max(m,Math.abs(v[i]));return [a/16000,m/32768];}));
  const e=sdrEnvCache.get(v);return e.slice(0,Math.max(2,Math.ceil(e.length*hasta/v.length)));
}
const sdrDistintas=(a,b)=>{let d=0;const n=Math.min(a.length,b.length);for(let i=0;i<n;i++)if(a[i]!==b[i])d++;return d+Math.abs(a.length-b.length);};

function sdrArchivoAudio(paso,f){
  const u=f/(SDR_CUADROS_ARCHIVO[paso]-1);
  const tx=sdrMuestras("aireOriginal"), rx=sdrMuestras("aireRecuperado"), ref=sdrMuestras("emuReferencia"), emu=sdrMuestras("emuEmulador");
  const etapas=[["r-tx","Transmitido","10 s · 16 kHz","2 560 000 bits"],["r-banco","Banco","2 667/2 667","paquetes"],["r-emu","Emulador","800/800","paquetes"],["r-cmp","Comparar","0 diferencias","bit a bit"]];
  const hasta=Math.max(400,Math.round(u*tx.length));
  let visual, textos;
  if(paso===0){
    visual=sdrReproductor("aireOriginal","Transmitido · primeros 10 s")+
      graph("Tiempo [s]","Amplitud (envolvente)",[series("Transmitido",colors.ref,sdrEnvolvente(tx,hasta)),series("","transparent",[[0,0],[10,1]])]);
    textos=["Este es el audio que entra al transmisor: los primeros 10 s del vuelo de Ingenuity, a 16 kHz y 16 bits. Son 2 560 000 bits; el archivo completo tiene 38 412 784.",
      "es la referencia contra la que se compara todo lo recuperado: si un solo bit cambiara, cambiaría una muestra del WAV.",
      `<code>${SDR_REC_BANCO}/audio_original.wav</code>; bits en <code>resumen.json</code> (<code>bits_enviados</code>).`];
  }else if(paso===1){
    visual=sdrReproductor("aireOriginal","Transmitido")+sdrReproductor("aireRecuperado","Recuperado en el banco")+
      graph("Tiempo [s]","Amplitud (envolvente)",[series("Transmitido",colors.ref,sdrEnvolvente(tx,hasta)),series("Recuperado en el banco",colors.hw,sdrEnvolvente(rx,hasta),true),series("","transparent",[[0,0],[10,1]])]);
    textos=["Recuperado por aire con un Pluto+ (TX1 → RX1) a 915 MHz: 2 667 de 2 667 paquetes en 675 lecturas y 30,9 s, con 2 copias descartadas por CRC. Las dos envolventes se superponen.",
      "el CRC descarta las copias dañadas y la repetición cíclica trae otra; por eso el archivo llega entero aunque el canal no sea perfecto.",
      `<code>${SDR_REC_BANCO}/audio_recuperado.wav</code> y <code>resumen.json</code>.`];
  }else if(paso===2){
    const n=Math.max(400,Math.round(u*ref.length));
    visual=sdrReproductor("emuReferencia","Transmitido · segundos 42 a 45")+sdrReproductor("emuEmulador","Recuperado en el emulador")+
      graph("Tiempo desde el segundo 42 [s]","Amplitud (envolvente)",[series("Transmitido",colors.ref,sdrEnvolvente(ref,n,180)),series("Recuperado en el emulador",colors.sim,sdrEnvolvente(emu,n,180),true),series("","transparent",[[0,0],[3,1]])]);
    textos=["En el emulador calibrado se envió un recorte de 3 s (segundos 42 a 45, 768 000 bits): 800 de 800 paquetes en 299 lecturas, con 6 copias descartadas por CRC.",
      "el emulador reproduce el ruido y los efectos medidos en el banco; recuperar el archivo ahí permite probar la cadena entera sin la placa.",
      "<code>presentacion/recuperacion/recuperacion-emulador.json</code> (<code>recorte_audio_s</code>, <code>archivos.audio</code>); WAV en <code>presentacion/recuperacion/</code>."];
  }else{
    const dBanco=sdrDistintas(tx,rx), dEmu=sdrDistintas(ref,emu);
    const t0=Math.round(4.2*16000), win=Array.from({length:320},(_,k)=>t0+k);
    visual=graph("Tiempo [ms]","Muestra / 32 768",[series("Transmitido",colors.ref,win.map(i=>[(i-t0)/16,tx[i]/32768])),series("Banco",colors.hw,win.slice(0,Math.max(2,Math.round(u*320))).map(i=>[(i-t0)/16,rx[i]/32768]),true)])+
      tabla(["Ensayo","Bits","Diferencias finales","Muestras distintas (en la página)"],[
        ["Banco · 10 s","2 560 000","0",`${dBanco} de ${sdrMiles(tx.length)}`],
        ["Banco · audio completo","38 412 784","0","WAV no guardado"],
        ["Emulador · 3 s","768 000","0 (SHA-256 iguales)",`${dEmu} de ${sdrMiles(ref.length)}`]]);
    textos=[`Comparado bit a bit, lo recuperado es idéntico a lo transmitido. En esta página se comparan además las muestras de los WAV embebidos: ${dBanco} distintas en el banco y ${dEmu} en el emulador. El gráfico muestra 20 ms desde el segundo 4,2: las dos curvas coinciden.`,
      "con CRC y reensamblado por número de secuencia el enlace no entrega un audio «parecido»: entrega el mismo archivo o no lo da por completo. La calidad del canal se paga en tiempo, no en errores.",
      `<code>resumen.json</code> de cada ensayo (<code>errores</code>); <code>recuperacion-emulador.json</code> (<code>sha256_bits_tx</code> = <code>sha256_bits_rx</code>); la cuenta de muestras se hace con los WAV embebidos.`];
  }
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+sdrNota("Banco: TX −10 dB, RX 60 dB, 915 MHz. El audio completo del banco se recuperó sin diferencias en 501 s, pero su WAV no quedó en el repositorio.");
}

function sdrArchivoTexto(paso,f){
  const u=f/(SDR_CUADROS_ARCHIVO[paso]-1), T=TEXTOS_RECUPERADOS, orig=SDR_TEXTO_ORIGINAL;
  const etapas=[["r-tx","Transmitido","225 bytes","1 800 bits"],["r-banco","Banco","1/1","paquete"],["r-emu","Emulador","1/1","paquete"],["r-cmp","Comparar","0 diferencias","byte a byte"]];
  const recorte=s=>s.slice(0,Math.max(1,Math.round(u*s.length)));
  const pre=(t,s)=>`<div class="sdr-texto-col"><b>${t}</b><pre>${recorte(s).replace(/&/g,"&amp;").replace(/</g,"&lt;")}</pre></div>`;
  let visual, textos;
  if(paso===0){
    visual=`<div class="sdr-textos">${pre("Transmitido",orig)}</div>`;
    textos=["Este es el parche de navegación que entra al transmisor: 10 líneas CLAVE=VALOR, 225 bytes, 1 800 bits.",
      "es la referencia: el receptor tiene que entregar exactamente estos bytes, porque un valor alterado cambiaría la configuración del rover.",
      `<code>${SDR_REC_TEXTO}/texto_original.txt</code>.`];
  }else if(paso===1||paso===2){
    const banco=paso===1, s=banco?T.textoBanco:T.textoEmulado;
    visual=`<div class="sdr-textos">${pre("Transmitido",orig)}${pre(banco?"Recuperado en el banco":"Recuperado en el emulador",s)}</div>`;
    textos=[banco?"Texto recuperado por aire con un Pluto+ (TX1 → RX1) a 915 MHz.":"Texto recuperado en el emulador calibrado, con el mismo receptor.",
      banco?"es el resultado del enlace real; cuántas lecturas y cuánto tiempo llevó se ve en Recepción y tasa.":"confirma que el emulador reproduce también la recuperación del archivo, no solo la BER.",
      banco?`<code>${SDR_REC_TEXTO}/texto_recuperado.txt</code> y <code>resumen.json</code>.`:"<code>presentacion/recuperacion/texto-emulador.txt</code> y <code>recuperacion-emulador.json</code>."];
  }else{
    const dif=s=>{let d=0;for(let i=0;i<Math.max(s.length,orig.length);i++)if(s[i]!==orig[i])d++;return d;};
    visual=tabla(["Ensayo","Bytes","Diferencias (en la página)","Registro del ensayo"],[
      ["Banco",String(T.textoBanco.length),String(dif(T.textoBanco)),"0 errores en 1 800 bits; texto igual"],
      ["Emulador",String(T.textoEmulado.length),String(dif(T.textoEmulado)),"0 errores; SHA-256 iguales"]]);
    textos=["Byte a byte, los dos textos recuperados son idénticos al transmitido: la página los compara y no encuentra diferencias.",
      "con CRC el receptor no entrega un texto aproximado: entrega el mismo archivo o no lo da por recibido.",
      `<code>${SDR_REC_TEXTO}/resumen.json</code> (<code>errores</code>, <code>texto_igual</code>); <code>recuperacion-emulador.json</code>.`];
  }
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+sdrNota("Banco: TX −10 dB, RX 60 dB, 915 MHz.");
}

const sdrArchivoRecuperado=(paso,f=0)=>isMan()?sdrArchivoTexto(paso,f):sdrArchivoAudio(paso,f);
sdrBloquesActivos[SDR_CAP_ARCHIVO]=[["Archivo recuperado",4,sdrArchivoRecuperado,SDR_CUADROS_ARCHIVO]];
if(typeof sdrVistasMan!=="undefined")sdrVistasMan[SDR_CAP_ARCHIVO]=[["Archivo recuperado",4,sdrArchivoRecuperado,SDR_CUADROS_ARCHIVO]];
