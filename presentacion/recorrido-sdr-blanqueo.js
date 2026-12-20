// Whitening (blanqueo) de la capa de enlace: el registro CCSDS-255, el XOR en TX, el mismo XOR en RX y el reinicio por trama.
// Fuentes: src/cda/fuente/aleatorizador.py (ccsds255, secuencia_pn), src/cda/sdr/enlace.py (CapaEnlace).

RECORRIDO_SDR.capitulos.push({titulo:"Whitening — Blanquear y quitar el blanqueo",bloques:[{titulo:"",tablas:[]}]});
const SDR_CAP_BLANQUEO=RECORRIDO_SDR.capitulos.length-1;
const SDR_CUADROS_BLANQUEO=[70,50,50,50];
const SDR_FUENTE_BLANQUEO="<code>src/cda/fuente/aleatorizador.py</code> (<code>ccsds255</code>, <code>secuencia_pn</code>) y <code>src/cda/sdr/enlace.py</code> (<code>CapaEnlace._blanquear</code>).";

const sdrRachaMax=b=>{let m=0,r=0;b.forEach((x,i)=>{r=i&&x===b[i-1]?r+1:1;m=Math.max(m,r);});return m;};
const sdrTransiciones=b=>b.reduce((n,x,i)=>n+(i&&x!==b[i-1]?1:0),0);
const sdrFilaBits=(t,b,marcas=[],clase="")=>`<span>${t}</span><code class="${clase}">${b.map((x,i)=>(i&&i%4===0?" ":"")+(marcas.includes(i)?`<mark>${x}</mark>`:x)).join("")}</code>`;

function sdrBlanqueo(paso,f){
  const u=f/(SDR_CUADROS_BLANQUEO[paso]-1), P=sdrPaqueteReal(), pn=sdrPN(P.B), man=isMan();
  const etapas=[["w-reg","Registro","8 bits","período 255"],["w-tx","Blanquear","TX","plano ⊕ PN"],["w-rx","Quitar","RX","recibido ⊕ PN"],["w-trama","Reinicio","por trama","estado 1111 1111"]];
  const r=P.U-P.L, a0=48+P.L, ventana=32; // ventana dentro del relleno (o al final de los datos si no hay)
  const ini=r>=ventana?a0:Math.max(0,P.B-16-ventana);
  let visual, textos;
  if(paso===0){
    sdrPN(300); const s=sdrPN255, k=Math.min(24,Math.floor(u*25)); // k desplazamientos
    const estado=Array.from({length:8},(_,i)=>s[k+i]), taps=[0,1,2,3,4,6], nuevo=taps.reduce((x,t)=>x^estado[t],0);
    const celdas=estado.map((b,i)=>`<div class="sdr-lfsr-celda${taps.includes(i)?" tap":""}${i===0?" sale":""}"><i>s[${k+i}]</i><b>${b}</b></div>`).join("");
    visual=`<div class="sdr-lfsr"><div class="sdr-lfsr-reg">${celdas}<div class="sdr-lfsr-nuevo">⊕ de las marcadas = <b>${nuevo}</b> → entra por la derecha</div></div>`+
      `<div class="sdr-bits">${sdrFilaBits("PN generada",s.slice(0,k+1),[k])}</div></div>`;
    textos=[`Un registro de 8 bits arranca en 1111 1111. En cada paso sale el bit de la izquierda (es el bit PN) y entra por la derecha el XOR de las posiciones 0, 1, 2, 3, 4 y 6. Van ${k+1} bits generados.`,
      "con 8 bits y esas derivaciones el registro recorre los 255 estados no nulos antes de repetirse: la secuencia parece aleatoria, pero el receptor la puede generar igual.",
      SDR_FUENTE_BLANQUEO];
  }else if(paso===1){
    const n=Math.max(1,Math.round(u*ventana)), plano=P.plano.slice(ini,ini+ventana), q=pn.slice(ini,ini+ventana), blanco=P.blanco.slice(ini,ini+ventana);
    visual=sdrDiagramaPaquete(P,{ver:["seq","total","nbits","datos","relleno","crc"],activo:r?"relleno":"datos",llaveBlanqueo:true,bits:P.blanco,blanqueado:true})+
      tarjeta(`<div class="sdr-bits">${sdrFilaBits(`plano · bits ${sdrMiles(ini)}–${sdrMiles(ini+ventana-1)}`,plano)}${sdrFilaBits("PN",q)}${sdrFilaBits("blanqueado",blanco.slice(0,n))}</div>`)+
      tabla(["Paquete completo","Racha más larga","Transiciones","Unos"],[
        ["Plano",`${sdrMiles(sdrRachaMax(P.plano))} bits`,sdrMiles(sdrTransiciones(P.plano)),`${num(100*P.plano.reduce((a,b)=>a+b,0)/P.B,1)} %`],
        ["Blanqueado",`${sdrMiles(sdrRachaMax(P.blanco))} bits`,sdrMiles(sdrTransiciones(P.blanco)),`${num(100*P.blanco.reduce((a,b)=>a+b,0)/P.B,1)} %`]]);
    textos=[`Después del CRC, los ${sdrMiles(P.B)} bits del paquete se combinan bit a bit (XOR) con la PN. Los datos ya venían aleatorizados desde la fuente (Lab 1, una vez por archivo); el whitening es una segunda capa que cubre todo el paquete y se reinicia por trama. ${r?`El relleno eran ${sdrMiles(r)} ceros seguidos; ahora`:"Ahora"} la racha más larga es de ${sdrRachaMax(P.blanco)} bits.`,
      `${man?"Manchester ya garantiza una transición por bit, pero":"QPSK no tiene transiciones propias:"} una racha larga de ceros da símbolos iguales seguidos, el espectro se concentra en rayas y el seguimiento de fase y de tiempo se queda sin información. Blanquear deja unos y ceros mezclados, como datos aleatorios.`,
      SDR_FUENTE_BLANQUEO];
  }else if(paso===2){
    const k=ini+9, rx=P.blanco.map((b,i)=>i===k?b^1:b), sale=rx.map((b,i)=>b^pn[i]), errores=sale.reduce((n,b,i)=>n+(b!==P.plano[i]),0);
    const m=u>.5?[9]:[], v=x=>x.slice(ini,ini+ventana);
    visual=tarjeta(`<div class="sdr-bits">${sdrFilaBits("recibido",v(rx),[9])}${sdrFilaBits("PN (reiniciada)",v(pn))}${sdrFilaBits("sin blanqueo",v(sale).slice(0,Math.max(1,Math.round(u*2*ventana))),m)}${sdrFilaBits("original",v(P.plano))}</div>`)+
      tabla(["Bits recibidos con error","Errores después de quitar el blanqueo","Posición"],[["1",String(errores),`bit ${sdrMiles(k)} en los dos casos`]]);
    textos=["El receptor hace el mismo XOR con la misma PN: como b ⊕ PN ⊕ PN = b, vuelven los bits originales. Acá llegó un bit invertido por el canal.",
      "el aleatorizador es aditivo: cada bit se combina solo con su bit PN, así que un error del canal sigue siendo un único error en la misma posición. Uno multiplicativo (autosincronizado) lo multiplicaría por la cantidad de derivaciones. Después, el CRC decide si la copia sirve.",
      SDR_FUENTE_BLANQUEO];
  }else{
    const tramas=[0,1,2].map(t=>`<div class="sdr-blq-trama${u*3>t?" on":""}"><b>Trama ${t+1}</b><small>${man?"idle + ASM":"STF + LTF"}</small><span>PN desde 1111 1111</span><code>${sdrGrupos(pn.slice(0,16))} …</code></div>`).join("");
    visual=`<div class="sdr-blq-tramas">${tramas}</div>`+
      tabla(["Enlace","Bits blanqueados por trama","PN usada"],[["QPSK","1 024","4 períodos de 255 + 4 bits"],["Manchester","2 048","8 períodos de 255 + 8 bits"]]);
    textos=[`La PN arranca de nuevo en cada trama, en el primer bit del paquete, justo después del ${man?"ASM":"preámbulo"}. El receptor sabe dónde empieza porque ya sincronizó la trama.`,
      "el búfer cíclico entrega copias repetidas, cortadas y en cualquier orden. Si el registro siguiera de una trama a la siguiente, una trama perdida desalinearía todo lo que viene; reiniciado, cada copia se puede leer sola.",
      "<code>src/cda/sdr/enlace.py</code>: <code>secuencia_pn(\"ccsds255\", bits_payload)</code> se calcula una vez y se aplica igual a cada paquete. En el Lab 1 la misma secuencia se reiniciaba por archivo."];
  }
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    (paso===1?sdrNota("No se cancelan: las dos usan CCSDS-255 pero en fases distintas. En QPSK, en el paquete k la de fuente va corrida k·960 bits y la del enlace arranca 48 bits antes de los datos; cancelarse exigiría 195·k ≡ 48 (mód 255), que no tiene solución porque 48 no es múltiplo de 15. El texto entra en un solo paquete Manchester, con 48 bits de diferencia. Aunque coincidieran, no habría errores: esos datos solo viajarían sin aleatorizar."):"")+
    sdrNota(`Paquete ${P.seq} de ${P.N} de ${sdrMiles(P.B)} bits. Los bits del mensaje son ilustrativos; la PN y el XOR se calculan como en <code>src/cda/sdr/enlace.py</code>.`);
}
sdrBloquesActivos[SDR_CAP_BLANQUEO]=[["Whitening",4,sdrBlanqueo,SDR_CUADROS_BLANQUEO]];
if(typeof sdrVistasMan!=="undefined")sdrVistasMan[SDR_CAP_BLANQUEO]=[["Whitening",4,sdrBlanqueo,SDR_CUADROS_BLANQUEO]];
