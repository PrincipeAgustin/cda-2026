"use strict";

const {capitulos, s2, s7, forward, recuperados} = RECORRIDO_SDR;
const $ = id => document.getElementById(id);
const num = (v, d = 2) => Number.isFinite(v) ? new Intl.NumberFormat("es-AR", {maximumFractionDigits:d}).format(v) : "—";
const campos = rows => '<div class="fields">' + rows.map(([n,v]) => `<div><strong>${n}</strong><span>${v}</span></div>`).join("") + "</div>";
const tabla = (headers, rows) => '<div class="table-scroll"><table><thead><tr>' +
  headers.map(x => `<th scope="col">${x}</th>`).join("") + "</tr></thead><tbody>" +
  rows.map(row => "<tr>" + row.map(x => `<td>${x ?? "—"}</td>`).join("") + "</tr>").join("") + "</tbody></table></div>";
const tarjeta = text => `<div class="card">${text}</div>`;
const select = (id, label, values) => `<label>${label} <select id="${id}">${values.map(v => {
  const [key, name] = Array.isArray(v) ? v : [v,v];
  return `<option value="${key}" ${String(state[id]) === String(key) ? "selected" : ""}>${name}</option>`;
}).join("")}</select></label>`;
const slider = (id,label,min,max,step=1) => `<label>${label} <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${state[id]}"></label>`;
// Embebido en el recorrido 3D, el enlace se elige solo desde la tarjeta de la página que lo contiene.
const selectorEnlace = () => document.body.classList.contains("embebido") ? "" : select("mode","Enlace",[["qpsk","Retorno"],["man","Ida"]]);
const controls = (...items) => '<div class="controls">' + items.join("") + "</div>";
const colors = {modelo:"#83e4b8",sim:"#5ed6f1",hw:"#ffb779",ref:"#bca5ff"};
const groups = [
  [0,"Trama y sincronización"],[9,"Emulador y banco"],[11,"Entrega por paquetes"],
  [15,"Señal y métricas"],[21,"Recuperación y cierre"]
];
const grupo = i => groups.findLast(([start]) => start <= i)?.[1] ?? groups[0][1];
const query = new URLSearchParams(location.search);
const vistaProyeccion = !$("speaker");
if(query.get("embed")==="1")document.body.classList.add("embebido");
let cap = 0, sub = 0, frame = 0, chart, cursorTimer;
const graficas = [];
const state = {mode:query.get("enlace")==="man"?"man":"qpsk",bits:1024,cfo:1000,phi:25,off:0,gap:64,gapDemo:64,
  scale:1,backoff:0,tx:-40,loss:65.17,evm:10,n:51200,sweep:"det",axis:"tx",
  buffer:32768,s2gain:-10,s2view:"bloque",transmit:"1",mensaje:2000,alterar:"ninguno",run:"audio",cursor:0,pon:11,poff:1,activity:.9};
const isMan = () => state.mode === "man";
const yprob = value => GraficaSDR.prob(value);
const sample = (x0,x1,n,fn) => Array.from({length:n}, (_,i) => {
  const x=x0+(x1-x0)*i/(n-1); return [x,fn(x)];
});
function graph(labelX,labelY,series,{log=false,zero=false,iq=false}={}) {
  chart={labelX,labelY,series,log,iq};
  const indice = graficas.push(chart)-1;
  return `<figure><canvas id="${indice===0?"plot":"plot-"+indice}" data-grafica="${indice}" aria-label="${labelY} frente a ${labelX}" role="img"></canvas><figcaption class="legend">
    ${series.filter(s=>s.label).map(s=>`<span style="--accent:${s.color}">${s.label}</span>`).join("")}
    ${zero?"<span style='--accent:#8293b1'>▽ 0 errores, situado en 1/N</span>":""}</figcaption></figure>`;
}
function draw(){
  document.querySelectorAll("[data-grafica]").forEach(canvas=>dibujarGrafica(canvas,graficas[+canvas.dataset.grafica]));
}
function dibujarGrafica(canvas,chart) {
  if(!chart || !canvas || canvas.clientWidth<90) return;
  const w=canvas.clientWidth,h=canvas.clientHeight, scale=Math.min(devicePixelRatio||1,2);
  canvas.width=w*scale; canvas.height=h*scale;
  const g=canvas.getContext("2d"); g.scale(scale,scale);
  const {labelX,labelY,series,log,iq}=chart, pts=series.flatMap(s=>s.data).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1])&&(!log||p[1]>0));
  if(!pts.length) return;
  let loX=Math.min(...pts.map(x=>x[0])),hiX=Math.max(...pts.map(x=>x[0]));
  if(loX===hiX){loX-=1;hiX+=1;}
  const logY=y=>log?Math.log10(y):y;
  let loY=Math.min(...pts.map(x=>logY(x[1]))),hiY=Math.max(...pts.map(x=>logY(x[1])));
  if(log){loY=Math.floor(loY);hiY=Math.ceil(hiY);}
  if(loY===hiY){loY-=1;hiY+=1;}
  let x0=69,x1=w-20,y0=18,y1=h-55;
  if(iq){
    const lado=Math.min(x1-x0,y1-y0), centroX=(x0+x1)/2, centroY=(y0+y1)/2;
    x0=centroX-lado/2;x1=centroX+lado/2;y0=centroY-lado/2;y1=centroY+lado/2;
    loX=loY=-1.2;hiX=hiY=1.2;
  }
  const X=x=>x0+(x-loX)*(x1-x0)/(hiX-loX), Y=y=>y1-(logY(y)-loY)*(y1-y0)/(hiY-loY);
  g.font="11px system-ui";g.strokeStyle="#34445f";g.fillStyle="#b4c2db";
  for(let i=0;i<=4;i++){
    const x=x0+(x1-x0)*i/4,y=y1-(y1-y0)*i/4;
    g.beginPath();g.moveTo(x,y0);g.lineTo(x,y1);g.moveTo(x0,y);g.lineTo(x1,y);g.stroke();
    g.textAlign="center";g.fillText(num(loX+(hiX-loX)*i/4,2),x,y1+17);
    const t=loY+(hiY-loY)*i/4;g.textAlign="right";g.fillText(log?yprob(10**t):num(t,2),x0-7,y+4);
  }
  g.textAlign="center";g.fillText(labelX,(x0+x1)/2,h-13);
  g.save();g.translate(13,(y0+y1)/2);g.rotate(-Math.PI/2);g.fillText(labelY,0,0);g.restore();
  for(const [a,b,color] of chart.ventanas??[]){
    g.fillStyle=color;
    g.fillRect(X(Math.max(loX,a)),y0,Math.max(0,X(Math.min(hiX,b))-X(Math.max(loX,a))),y1-y0);
  }
  if(Number.isFinite(chart.active)){g.strokeStyle="#83e4b8";g.setLineDash([5,4]);g.beginPath();g.moveTo(X(chart.active),y0);g.lineTo(X(chart.active),y1);g.stroke();g.setLineDash([]);}
  for(const s of series){
    g.strokeStyle=s.color;g.fillStyle=s.color;g.lineWidth=2;g.setLineDash(s.dashed?[5,4]:[]);
    g.beginPath();let open=false;
    for(const [x,y,limit] of s.data){
      if(!Number.isFinite(x)||!Number.isFinite(y)||(log&&y<=0)||limit){open=false;continue;}
      if(open)g.lineTo(X(x),Y(y));else g.moveTo(X(x),Y(y));open=true;
    }
    if(!s.scatter)g.stroke();g.setLineDash([]);
    if(s.data.length>60&&!s.scatter)continue;
    for(const [x,y,limit] of s.data){
      if(!Number.isFinite(x)||!Number.isFinite(y)||(log&&y<=0))continue;
      g.beginPath();if(limit){g.moveTo(X(x)-4,Y(y)-3);g.lineTo(X(x)+4,Y(y)-3);g.lineTo(X(x),Y(y)+5);g.closePath();}else g.arc(X(x),Y(y),3,0,Math.PI*2);g.fill();
    }
  }
}
const series=(label,color,data,dashed=false)=>({label,color,data,dashed});
function pulse(t) {return Math.exp(-2*t*t);}
function frames(){
  const names=isMan()?[["Idle","64 bits"],["ASM","24 bits"],["Bloque",state.bits+" bits"]]:
    [["STF","32 símbolos"],["LTF","64 símbolos"],["Bloque",state.bits/2+" símbolos"],["Guarda",state.gap+" períodos"]];
  const n=isMan()?(88+state.bits)*80:(96+state.bits/2+state.gap)*8+48;
  return controls(selectorEnlace(),select("bits","Bits del bloque",[512,768,1024,1280,1536,2048]),isMan()?"":select("gap","Guarda [períodos]",[0,32,64,128]))+
    campos(names)+tabla(["Magnitud","Valor"],[["Capacidad útil",num(state.bits-64,0)+" bits"],["Muestras de la trama",num(n,0)],["Duración nominal",num(1000*n/(isMan()?2560000:8192000),3)+" ms"]]);
}
function preamble(){
  const forwardMode=isMan()||cap===22;
  const base=forwardMode?[1,-1,1,1,-1,1,-1,-1]:cap===5?[1,1,-1,1,-1,-1,1,-1]:[1,-1,1,-1,1,-1,1,-1];
  const captures=[-1,1,1,-1,-1,1,1,-1,1,-1,1,...base,-1,1,-1,1,1,-1,1];
  const dot=offset=>base.reduce((sum,value,i)=>sum+value*captures[offset+i],0)/base.length;
  const n=captures.length-base.length;
  const chartHtml=graph("Inicio de ventana [muestras del ejemplo]","Correlación normalizada",[
    series("Ventana frente a plantilla",colors.sim,Array.from({length:n+1},(_,i)=>[i,dot(i)]))]);
  chart.active=state.cursor;
  return controls(slider("cursor","Inicio de la ventana",0,n),'<button id="moveCursor" type="button">'+(cursorTimer?"Pausar ventana":"Mover ventana")+"</button>")+
    campos(base.map((bit,i)=>[String(captures[state.cursor+i]>0?1:0),bit>0?"Ref. 1":"Ref. 0"]))+
    campos([["Correlación",num(dot(state.cursor),3)],["Posición de la coincidencia",11]])+chartHtml+
    '<p class="muted">Ejemplo discreto de alineación. En el SDR la correlación se calcula sobre la forma de onda. La repetición del STF también permite comparar la señal consigo misma.</p>';
}
function powerEstimate(){
  const signal=(state.pon-state.poff)/state.activity;
  const db=signal>0?10*Math.log10(signal/state.poff*4):null;
  return controls(slider("pon","Potencia con TX encendido [u. lineales]",1,30),slider("poff","Potencia de ruido [u. lineales]",1,10),slider("activity","Factor de actividad",.5,1,.05))+
    campos([["Potencia activa",signal>0?num(signal):"—"],["Fs/Rb en retorno","4 muestras/bit"],["Eᵦ/N₀ estimado",db===null?"—":num(db)+" dB"]])+
    tabla(["Ajuste TX","Banco · potencia","Banco · EVM","Emulador · potencia","Emulador · EVM"],[["−40 dB","9,5 dB","7,5 dB","8,9 dB","8,1 dB"],["−10 dB","38,2 dB","17,5 dB","38,9 dB","18,1 dB"]]);
}
function circularExample(){
  const previous=t=>.3*Math.exp(-2*(t+.5)**2);
  const current=t=>.6*Math.exp(-2*(t-.5)**2);
  return graph("Tiempo relativo a la unión","Amplitud relativa",[
    series("Cola de la vuelta anterior",colors.ref,sample(-1,2,130,previous)),
    series("Pulso de la vuelta nueva",colors.sim,sample(-1,2,130,current)),
    series("Suma en la unión circular",colors.hw,sample(-1,2,130,t=>previous(t)+current(t)))
  ])+'<p class="muted">Esquema de la unión entre vueltas, con pulsos ilustrativos.</p>';
}
function synthesis(){
  const theory=[[2,.03751],[4,.01250],[6,.002388],[8,.000191],[10,.00000387]],labs=[[2,.03822],[4,.01198],[6,.002548],[8,.000204],[10,.00000379]];
  const historical=[[2,.04178],[4,.01484],[6,.003190],[8,.000277],[10,1/61440,true]];
  const bench=BARRIDO_S1.qpsk.banco.filter(r=>r[4]&&r[5]>=2&&r[5]<=12).map(r=>[r[5],(r[3]||1)/r[4],!r[3]]);
  return graph("Eᵦ/N₀ [dB]","BER",[
    series("QPSK teórica",colors.ref,theory,true),series("Simulación Lab 3",colors.modelo,labs),
    series("SimPluto · ensayo histórico",colors.sim,historical),
    {...series("Banco S1 · Eᵦ/N₀ por EVM",colors.hw,bench),scatter:true}],{log:true,zero:true})+
    '<p class="muted">Los Labs y SimPluto histórico usan Eᵦ/N₀ de referencia. Los puntos físicos usan Eᵦ/N₀ estimado por EVM y cuentan los bits de tramas detectadas.</p>'+
    tabla(["Etapa","Resultado"],[["Simulación","QPSK a 8 dB: 214 errores / 1 048 576 bits"],["Emulador · audio","40 014 paquetes, 0 diferencias finales"],["Banco · audio","40 014 paquetes, 0 diferencias finales"],["Emulador y banco · texto","225 bytes exactos en ambos"]]);
}
function acquisition(){
  const times=sample(0,1,161,x=>Math.cos(2*Math.PI*state.cfo*x/1000+state.phi*Math.PI/180));
  return controls(slider("cfo","Corrimiento [Hz]",0,1500,50),slider("phi","Fase inicial [°]",-90,90))+
    campos([["Fase inicial",state.phi+"°"],["Giro en 1 ms",num(state.cfo*.36)+"°"]])+
    graph("Tiempo [ms]","Amplitud relativa",[series("Señal con corrimiento",colors.sim,times),series("Tras corregir frecuencia y fase",colors.hw,[[0,1],[1,1]])])+
    '<p class="muted">Ejemplo de una componente en banda base. El STF estima el giro entre repeticiones. Una referencia conocida permite medir la fase restante.</p>';
}
function guard(){
  const d=state.gapDemo/16, x1=d+3;
  return controls(slider("gapDemo","Guarda del ejemplo",0,64,8))+
    graph("Tiempo relativo","Amplitud",[series("Cola del pulso anterior",colors.sim,sample(-2,x1,130,x=>pulse(x))),series("Primer pulso siguiente",colors.hw,sample(-2,x1,130,x=>pulse(x-d-1)))])+
    '<p class="muted">Pulsos ilustrativos. El barrido físico S3 probó guardas de 32, 64 y 128 símbolos.</p>';
}
function sizeSweep(physical){
  if(isMan()){
    const measured=[[262144,27,50],[524288,50,50]], em=forward.filter(p=>p.ganancia_tx_db===-10);
    return controls(selectorEnlace())+graph("Búfer de recepción [muestras]","Detección [%]",[
      series("Emulador calibrado",colors.sim,em.map(p=>[p.bufer_muestras,100*p.detectadas/p.tramas])),
      series("Banco físico",colors.hw,measured.map(([b,d,n])=>[b,100*d/n]))
    ])+tabla(["Búfer","Emulador","Banco"],measured.map(([b,d,n])=>[num(b,0),em.find(p=>p.bufer_muestras===b).detectadas+"/50",d+"/"+n]));
  }
  if(!physical){
    const gains=s2.filter(p=>p.bloque_bits===state.bits && p.bufer_muestras===32768).sort((a,b)=>a.ganancia_tx_db-b.ganancia_tx_db);
    const grid=s2.filter(p=>p.bufer_muestras===state.buffer && p.ganancia_tx_db===state.s2gain);
    const byGain=state.s2view==="ganancia";
    const rows=byGain?gains:grid;
    const getX=p=>byGain?p.ganancia_tx_db:p.bloque_bits;
    return controls(selectorEnlace(),select("s2view","Barrido",[["bloque","Bloques y búfer"],["ganancia","Ganancia TX"]]),
      ...(byGain?[select("bits","Bloque [bits]",[1024,1280])]:[select("buffer","Búfer [muestras]",[16384,32768,65536]),select("s2gain","Ganancia TX [dB]",[-10,-40])]))+
      (byGain?graph("Ganancia TX [dB]","Detección [%]",[series("Emulador calibrado",colors.sim,rows.map(p=>[getX(p),100*p.detectadas/p.lecturas_ensayo]))]):
        graph("Bloque [bits]","Mediana de lecturas",[series("Emulador calibrado",colors.sim,rows.map(p=>[getX(p),p.lecturas_mediana]))]))+
      tabla([byGain?"TX [dB]":"Bloque [bits]","Detecciones","Errores / bits","Envíos completos","Mediana de lecturas"],rows.map(p=>[p[byGain?"ganancia_tx_db":"bloque_bits"],p.detectadas+"/"+p.lecturas_ensayo,`${p.errores_bit} / ${num(p.bits_comparados,0)}`,p.corridas.length?`${p.completas}/3`:"—",p.lecturas_mediana]));
  }
  const x=[768,1024,2048], a=[51.95,66.57,46.63],b=[58.84,87.13,83.40];
  return controls(selectorEnlace())+graph("Bloque [bits]","Tasa útil mediana [kbit/s]",[series("Banco · 16 384 muestras",colors.ref,x.map((n,i)=>[n,a[i]])),series("Banco · 32 768 muestras",colors.hw,x.map((n,i)=>[n,b[i]]))])+
    tabla(["Bloque","16 384 muestras","32 768 muestras"],x.map((n,i)=>[n,num(a[i]),num(b[i])]))+
    '<p class="muted">Ajuste TX −10 dB. Mediana de tres transferencias cronometradas.</p>';
}
function ending(textMode){
  const key=textMode?"texto":state.run, [e,b]=recuperados[key];
  const p=textMode?null:controls(select("run","Archivo",[["audio","Audio completo"],["audio10","Recorte de 10 s"]]));
  const rows=[["Bits del mensaje","bits_enviados"],["Paquetes recuperados","paquetes_recibidos"],["Lecturas","lecturas"],["Rechazos por CRC","crc_fallidos"],["Diferencias finales","errores"],["Tiempo registrado [s]","segundos"]];
  return (p??"")+tabla(["Resultado","Emulador calibrado","Banco físico"],rows.map(([n,k])=>[n,num(e[k]),num(b[k])]))+
    (textMode?`<details><summary>Texto recuperado en los dos entornos</summary><pre>${TEXTOS_RECUPERADOS.textoBanco}</pre></details>`:
      '<div id="audioComparado" class="controls"><label>Emulador · primeros 10 s <audio preload="none" controls id="audioEmu"></audio></label><label>Banco físico · primeros 10 s <audio preload="none" controls id="audioBanco"></audio></label></div>')+
    '<p class="muted">Tiempo de ejecución del emulador y tiempo de transferencia por radio, respectivamente.</p>';
}
function linkSweep(){
  const series0=[[BARRIDO_S1[state.mode].cal,"Emulador calibrado",colors.sim],[BARRIDO_S1[state.mode].banco,"Banco físico",colors.hw]];
  const eb=state.axis==="eb", ber=state.sweep==="ber";
  const mapped=series0.map(([rows,label,color])=>series(label,color,rows.map(r=>[
    eb?r[5]:r[0],ber?r[4]?(r[3]||1)/r[4]:null:state.sweep==="det"?100*r[1]/r[2]:r[state.sweep==="evm"?5:6],ber&&r[4]&&!r[3]
  ]).filter(([x])=>x!==null).sort((a,b)=>a[0]-b[0])));
  const title={ber:"BER",det:"Detección [%]",evm:"Eᵦ/N₀ por EVM [dB]",pot:"Eᵦ/N₀ por potencia [dB]"}[state.sweep];
  return controls(selectorEnlace(),select("sweep","Indicador",[["det","Detección"],["ber","BER"],["evm","Eᵦ/N₀ por EVM"],["pot","Eᵦ/N₀ por potencia"]]),select("axis","Eje X",[["tx","Ganancia TX"],["eb","Eᵦ/N₀ por EVM"]]),select("tx","Punto [dB]",[-55,-50,-45,-40,-35,-30,-25,-20,-15,-10,-5]))+
    graph(eb?"Eᵦ/N₀ por EVM [dB]":"Ajuste TX [dB]",title,mapped,{log:ber,zero:ber})+
    tabla(["Entorno","Detecciones","Errores / bits","BER","Eᵦ/N₀ por EVM","Eᵦ/N₀ por potencia"],series0.map(([rows,label])=>{
      const r=rows.find(row=>row[0]===state.tx);return r?[label,`${r[1]}/${r[2]}`,`${r[3]}/${num(r[4],0)}`,r[4]?yprob(r[3]/r[4]):"—",num(r[5]),num(r[6])]:[label,"—","—","—","—","—"];
    }));
}
function scope(){
  const controlsAmp=controls(slider("scale","Pico antes de normalizar",.5,1.5,.05),select("backoff","Backoff [dB]",[0,-3,-6,-12]));
  const pico=16384*10**(state.backoff/20),pTx=7+state.tx+state.backoff-.745;
  const wave=t=>.75*Math.sin(12*t)+.25*Math.cos(5*t);
  if(sub===1){
    const entrada=sample(0,2,130,wave);
    const max=Math.max(...entrada.map(([,v])=>Math.abs(v)));
    return controlsAmp+graph("Tiempo relativo","Amplitud digital",[series("Antes de normalizar",colors.ref,entrada.map(([t,v])=>[t,v/max*state.scale])),
      series("Normalizada",colors.modelo,entrada.map(([t,v])=>[t,v/max])),
      series("Con backoff",colors.sim,entrada.map(([t,v])=>[t,v/max*10**(state.backoff/20)]))])+
      campos([["Escala directa",num(16384*state.scale,0)+" cuentas"],["Normalizada y con backoff",num(pico,0)+" cuentas"]]);
  }
  if(sub===2)return controls(select("backoff","Backoff [dB]",[0,-3,-6,-12]),slider("tx","Ganancia TX [dB]",-55,0),slider("loss","Pérdida efectiva [dB]",40,90,.01))+
    campos([["Referencia","7 dBm"],["Factor de forma","−0,745 dB"],["Potencia TX activa",num(pTx)+" dBm"],["Entrada del RX",num(pTx-state.loss)+" dBm"]])+
    graph("Ajuste de ganancia TX [dB]","Potencia activa estimada [dBm]",[
      series("Salida del TX",colors.sim,sample(-55,0,56,g=>7+g+state.backoff-.745)),
      series("Entrada del RX",colors.hw,sample(-55,0,56,g=>7+g+state.backoff-.745-state.loss))])+
    '<p class="muted">Modelo de referencia de retorno a 915 MHz. La pérdida efectiva engloba el montaje y la propagación. La ganancia RX actúa después de la potencia de entrada.</p>';
  if(sub===3)return graph("Entorno (1 emulador · 2 Pluto+)","Ruido con TX apagado [dBFS]",[
    {...series("Emulador calibrado",colors.sim,[[1,-40.36]]),scatter:true},
    {...series("Banco físico",colors.hw,[[2,-40.34]]),scatter:true}
  ])+tabla(["Instrumento","Configuración","Lectura"],[
    ["Emulador calibrado","8,192 MS/s · RX 60 dB","−40,36 dBFS"],
    ["Pluto+ físico","8,192 MS/s · RX 60 dB","−40,34 dBFS"],
    ["Analizador de espectro","RBW 300 kHz","≈ −99 dBm"]
  ])+'<p class="muted">El analizador muestra potencia en su ancho de banda de resolución. Las capturas del Pluto+ se expresan respecto del fondo de escala del receptor.</p>';
  const ensayos=s7.filter(p=>p.ganancia_tx_db===-40).sort((a,b)=>a.backoff_db-b.backoff_db);
  const medido=[[-6,40,.071],[-3,48,.011],[0,50,.00037]];
  const emulador=(indicador)=>series("Emulador calibrado",colors.sim,ensayos.map(p=>[p.backoff_db,indicador(p)]));
  return graph("Backoff [dB]","Detección [%]",[
    emulador(p=>100*p.detectadas/p.lecturas),series("Banco físico",colors.hw,medido.map(([b,n])=>[b,n*2]))
  ])+graph("Backoff [dB]","BER",[
    emulador(p=>p.ber),series("Banco físico",colors.hw,medido.map(([b,,ber])=>[b,ber]))
  ],{log:true})+tabla(["Backoff a TX −40 dB","Emulador · detección","Emulador · BER","Banco · detección","Banco · BER"],
    ensayos.map(p=>{const hw=medido.find(([b])=>b===p.backoff_db);return [p.backoff_db+" dB",p.detectadas+"/"+p.lecturas,yprob(p.ber),hw?hw[1]+"/50":"—",hw?yprob(hw[2]):"—"];}));
}
function evm(){
  const z=state.evm/100, points=[[.707,.707],[-.707,.707],[-.707,-.707],[.707,-.707]];
  return controls(slider("evm","EVM [%]",1,75))+
    graph("I","Q",[ {...series("Puntos ideales",colors.ref,points),scatter:true},series("Vector de error",colors.hw,[[.707,.707],[.707-z,.707]]) ],{iq:true})+
    campos([["EVM",num(state.evm)+" %"],["Energía relativa",num(100*z*z,3)+" %"],["Eᵦ/N₀ aproximado",num(10*Math.log10(1/(2*z*z)))+" dB"]]);
}
function manchester(){
  const bit=state.transmit==="1"?1:-1,d=state.off;
  const p=x=>x<.5?bit:-bit;
  const tone=x=>Math.cos(2*Math.PI*x);
  return controls(select("transmit","Bit",[["1","1 · positivo, negativo"],["0","0 · negativo, positivo"]]),select("off","Desplazamiento del oscilador RX [kHz]",[0,200]))+
    graph("Tiempo relativo al bit","Amplitud normalizada",[
      series("Q · dos mitades Manchester",colors.sim,[[0,p(0)],[.5,p(0)],[.5,p(1)],[1,p(1)]]),
      series("I · portadora en la captura",colors.hw,sample(0,1,100,x=>.5*(d?tone(x):1)))])+
    campos([["Primera mitad",p(0)>0?"+":"−"],["Segunda mitad",p(1)>0?"+":"−"],["Decisión por signo",bit>0?"1":"0"]])+
    '<p class="muted">El giro de la portadora se ilustra en tiempo relativo. En el SDR quitamos la continua antes de bajar los 200 kHz.</p>';
}
function lotes(){
  return controls('<button id="avanceLote">Siguiente lectura</button><button id="resetLote">Reiniciar lote</button>')+
    '<div class="fields">'+Array.from({length:8},(_,i)=>`<div class="${frame&&(i!==4||frame>=2)?"active":""}"><strong>Paquete ${i}</strong><span>${frame&&(i!==4||frame>=2)?"CRC válido":i===4&&frame===1?"Pendiente":"Por leer"}</span></div>`).join("")+"</div>"+
    tarjeta(["Búfer TX: ocho tramas en modo cíclico.","Lectura 1: se guardaron siete paquetes. Falta el 4.","Lectura 2: se completa el lote. El host cambia el búfer TX."][frame]);
}
function fuenteSDR(){
  if(isMan())return campos([["Entrada","225 bytes ASCII"],["Salida","1800 bits acondicionados"]])+
    tarjeta('<pre>'+TEXTOS_RECUPERADOS.textoBanco.replace(/&/g,"&amp;").replace(/</g,"&lt;")+'</pre>');
  if(!window.SDR_AUDIOS) return tabla(["Origen","Fuente SDR"],[["48 kHz","16 kHz · ley μ = 9 · 16 bits"]]);
  const raw=Uint8Array.from(atob(window.SDR_AUDIOS.aireOriginal),c=>c.charCodeAt(0));
  const pcm=new DataView(raw.buffer);
  const points=Array.from({length:240},(_,i)=>{
    const start=44+i*2*64;
    let pico=0;
    for(let j=0;j<64;j++){const x=pcm.getInt16(start+2*j,true);if(Math.abs(x)>Math.abs(pico))pico=x;}
    return [i*64/16000,pico/32768];
  });
  return campos([["WAV original","48 kHz"],["Versión transmitida","16 kHz · 16 bits · μ = 9"]])+
    graph("Tiempo [s]","Amplitud normalizada",[series("Picos por ventana · referencia de audio",colors.sim,points)]);
}
function paqueteSDR(){
  const total=Number(state.mensaje), bloque=Number(state.bits), utiles=bloque-64, n=Math.ceil(total/utiles);
  const ultimo=total-(n-1)*utiles;
  return controls(select("bits","Bloque [bits]",[768,1024,1280,2048]),select("mensaje","Mensaje [bits]",[1800,2000,40000]))+
    campos([["Cabecera","3 × 16 bits"],["Capacidad útil",num(utiles,0)+" bits"],["Verificación","CRC de 16 bits"]])+
    tabla(["Paquetes","Bits útiles en el último","Relleno del último"],[[n,ultimo,utiles-ultimo]]);
}
function crcDemo(){
  const mal=state.alterar!=="ninguno";
  return controls(select("alterar","Alterar una copia",[["ninguno","Paquete íntegro"],["cabecera","Cambiar secuencia 2 → 3"],["datos","Invertir un bit de datos"]]))+
    campos([["Secuencia leída",state.alterar==="cabecera"?"3":"2"],["CRC",mal?"El cálculo difiere del recibido":"Coincide con el recibido"],["Acción",mal?"Descartar esta copia":"Guardar paquete 2"]]);
}
function compararS1(){
  return linkSweep()+tarjeta('Resultados archivados en el banco y en <strong>SimPluto calibrado</strong>. Usá el selector para ver detección, BER y las dos lecturas de Eᵦ/N₀.');
}
const demos = {
  0:fuenteSDR,
  1:()=>isMan()?compararS1():"",
  2:paqueteSDR,3:preamble,4:acquisition,5:preamble,6:linkSweep,7:guard,8:frames,
  9:()=>{if(sub>0)state.s2view=sub===2?"ganancia":"bloque";return sizeSweep(false)+(isMan()?"":sdrTarjetaS2Emulador())},10:()=>sizeSweep(true),11:paqueteSDR,
  12:crcDemo,
  13:lotes,14:()=>campos([["Banco","Control local de TX y RX"],["Proximity-1","Confirmación acumulativa en modo confiable"]]),
  15:scope,16:evm,17:()=>controls(slider("evm","EVM [%]",1,75))+
    graph("EVM RMS [%]","Eᵦ/N₀ por EVM [dB]",[
      series("Modelo QPSK con ruido dominante",colors.sim,sample(1,75,75,x=>10*Math.log10(1/(2*(x/100)**2)))),
      {...series("Estimación seleccionada",colors.hw,[[state.evm,10*Math.log10(1/(2*(state.evm/100)**2))]]),scatter:true}
    ])+campos([["EVM RMS",num(state.evm)+" %"],["Energía relativa de error",num((state.evm/10)**2,3)+" %"],["Eᵦ/N₀ estimado",num(10*Math.log10(1/(2*(state.evm/100)**2)))+" dB"]]),
  18:powerEstimate,
  19:()=>sub===1?sdrCeroErrores():linkSweep(),20:linkSweep,21:ending,22:()=>sub===2?sizeSweep(true):sub===3?circularExample():[4,5].includes(sub)?preamble():manchester(),23:()=>ending(true),
  24:synthesis
};

const rutasSDR = [
  {modo:"qpsk", nombre:"Retorno · Audio", sentido:"Rover → orbitador", bloques:[
    [2,"Audio y paquetes","960 bits útiles"], [3,"Trama QPSK","STF · LTF · guarda"],
    [15,"Forma de onda TX","8,192 Mmuestras/s"], [9,"Enlace a 915 MHz","Emulador y Pluto+"],
    [4,"Sincronización RX","Frecuencia · fase"], [12,"CRC y lotes","Validación y reintento"],
    [21,"Audio recuperado","40 014 paquetes"]
  ]},
  {modo:"man", nombre:"Ida · Texto", sentido:"Orbitador → rover", bloques:[
    [2,"Texto y paquetes","1 800 bits de mensaje"], [22,"Trama Manchester","Idle · ASM"],
    [15,"Forma de onda TX","2,56 Mmuestras/s"], [10,"Enlace a 915 MHz","Emulador y Pluto+"],
    [22,"Sincronización RX","Portadora residual"], [12,"CRC","Validación del paquete"],
    [23,"Texto recuperado","225 bytes"]
  ]}
];

function renderDiagrama(){
  $("rutasSDR").innerHTML=rutasSDR.map(({modo,nombre,sentido,bloques})=>`
    <section class="ruta-sdr" aria-label="${nombre}">
      <div class="ruta-titulo"><strong>${nombre}</strong><span>${sentido}</span></div>
      <ol>${bloques.map(([indice,titulo,detalle],i)=>{
        const activo=state.mode===modo&&cap===indice&&(modo!=="man"||indice!==22||sub===(i===1?4:5));
        const zona=i<3?"tx":i===3?"canal":"rx";
        return `<li class="${zona}"><button data-ruta="${modo}" data-destino="${indice}" data-detalle="${modo==="man"&&indice===22?(i===1?4:5):0}" aria-current="${activo?"step":"false"}"><strong>${titulo}</strong><small>${detalle}</small></button></li>`;
      }).join("")}</ol>
    </section>`).join("");
}

function render(){
  chart=null;graficas.length=0;
  const data=capitulos[cap], bloque=data.bloques[sub]??data.bloques[0];
  $("chapters").innerHTML=capitulos.map((c,i)=> (groups.some(([start])=>start===i)?`<h3>${grupo(i)}</h3>`:"")+
    `<button data-cap="${i}" aria-current="${i===cap}">${c.titulo}</button>`).join("");
  $("trail").textContent=grupo(cap);
  $("titulo").textContent=data.titulo;
  $("position").textContent=`Capítulo ${cap+1} de ${capitulos.length}`;
  $("prev").disabled=cap===0;$("next").disabled=cap===capitulos.length-1;
  const ruta=new URLSearchParams({enlace:state.mode,cap:cap+1,vista:vistaProyeccion?"presentacion":"estudio"});
  $("analizadorLink").href=`laboratorio-sdr.html?${ruta}#analizador-principal`;
  if($("proyectar"))$("proyectar").href=`index.html?enlace=${state.mode}#cap-${cap+1}`;
  if(query.get("embed")!=="1")renderDiagrama();
  const tabs=data.bloques.filter((_,i)=>!sdrSeccionOculta(cap,i)).length>1?'<nav class="controls" aria-label="Secciones del capítulo">'+data.bloques.map((b,i)=>
    sdrSeccionOculta(cap,i)?"":`<button data-sub="${i}" aria-pressed="${sub===i}">${sdrTituloSeccion(cap,i,b.titulo)||"Resumen"}</button>`).join("")+"</nav>":"";
  $("demo").innerHTML=tabs+(vistaAnimadaSDR()??demos[cap]?.()??"");
  prepararAnimacionSDR();
  const speaker=$("speaker");
  if(speaker){
    const texto=RECORRIDO_SDR_GUION[cap]?.[sub]??"";
    speaker.innerHTML=`<details><summary>Guion para explicar · ${bloque?.titulo||"capítulo"}</summary>${texto}</details>`;
    if(window.renderMathInElement)window.renderMathInElement(speaker,{delimiters:[{left:"$$",right:"$$",display:true},{left:"$",right:"$",display:false}],throwOnError:false});
  }
  const extra=$("datosAdicionales");
  if(extra){
    const tablas=bloque?.tablas??[];
    extra.innerHTML=tablas.length?`<details><summary>Tablas de resultados</summary>${tablas.join("")}</details>`:"";
  }
  (speaker??extra)?.querySelectorAll("table").forEach(t=>{const wrap=document.createElement("div");wrap.className="table-scroll";t.before(wrap);wrap.append(t);});
  if($("audioEmu")){
    $("audioEmu").src="recuperacion/audio-s2-emulador-10s.wav";
    if(window.SDR_AUDIOS)$("audioBanco").src="data:audio/wav;base64,"+window.SDR_AUDIOS.aireRecuperado;
  }
  draw();
}
function move(i, detalle=0){
  clearInterval(cursorTimer);cursorTimer=null;
  cap=Math.max(0,Math.min(i,capitulos.length-1));sub=detalle;
  if([9,10].includes(cap))state.bits=state.mode==="man"?2048:1024;
  if(cap===22||cap===23){state.mode="man";state.transmit="1";}
  if(cap===19)state.sweep="ber";
  if(cap===20)state.sweep="det";
  history.replaceState(null,"","#cap-"+(cap+1));
  render(); $("titulo").focus({preventScroll:true});
}
$("chapters").onclick=e=>{const b=e.target.closest("[data-cap]");if(b)move(+b.dataset.cap);};
$("rutasSDR").onclick=e=>{
  const b=e.target.closest("[data-ruta]");
  if(!b)return;
  state.mode=b.dataset.ruta;
  state.bits=state.mode==="man"?2048:1024;
  move(+b.dataset.destino,+b.dataset.detalle);
};
$("prev").onclick=()=>move(cap-1);$("next").onclick=()=>move(cap+1);
$("demo").onclick=e=>{
  const button=e.target.closest("[data-sub]");
  if(button){clearInterval(cursorTimer);cursorTimer=null;sub=+button.dataset.sub;render();$("demo").querySelector(`[data-sub="${sub}"]`)?.focus();}
  if(e.target.id==="avanceLote"){frame=(frame+1)%3;render();$("avanceLote").focus();}
  if(e.target.id==="resetLote"){frame=0;render();$("resetLote").focus();}
  if(e.target.id==="moveCursor"){
    if(cursorTimer){clearInterval(cursorTimer);cursorTimer=null;}
    else cursorTimer=setInterval(()=>{state.cursor=(state.cursor+1)%20;render();},320);
    render();$("moveCursor").focus();
  }
};
$("demo").onchange=e=>{
  const id=e.target.id;if(!(id in state))return;
  state[id]=typeof state[id]==="number"?+e.target.value:e.target.value;
  if(id==="mode")state.bits=isMan()?2048:1024;
  render();$(id)?.focus({preventScroll:true});
};
new ResizeObserver(draw).observe($("demo"));
// Embebido, avisa su alto para que el panel que lo contiene no necesite una segunda barra de desplazamiento.
if(document.body.classList.contains("embebido")&&parent!==window){
  const avisarAlto=()=>parent.postMessage({sdrAlto:Math.ceil(document.querySelector("main").getBoundingClientRect().bottom+scrollY)+26},"*");
  new ResizeObserver(avisarAlto).observe(document.querySelector("main"));
}
window.addEventListener("load",()=>{if(window.renderMathInElement)render();});
const hash=/^#cap-(\d+)$/.exec(location.hash);
if(hash)cap=Math.max(0,Math.min(+hash[1]-1,capitulos.length-1));
else if(state.mode==="man")cap=22;
else if(query.get("etapa")==="comparativa")cap=24;
if(cap===19)state.sweep="ber";
const inicioSub=Number(query.get("sub"));
if(Number.isInteger(inicioSub)&&capitulos[cap].bloques[inicioSub])sub=inicioSub;
render();
