'use strict';
const $=id=>document.getElementById(id),{ensayo,integrado,db,lin}=BancoSDR;
const colors={grid:'#203541',dim:'#a0b1c1',text:'#edf5ff',blue:'#65cde5',gold:'#f2bd69',green:'#a5e0ac',pink:'#f0a4cd'};
const format=(n,d=2)=>Number.isFinite(n)?new Intl.NumberFormat('es-AR',{maximumFractionDigits:d}).format(n):'—';
const configs={
  qpsk:{rb:2048,sps:8,bits:1024,buffer:32768,perdida:65.17,pfsRx:-1.5,offset:.11},
  man:{rb:32,sps:8,bits:2048,buffer:524288,perdida:64.28,pfsRx:-4.7,offset:.17},
};
const defaults={fc:915,tx:-10,rx:60,backoff:0,pfs:7,nf:3,kelvin:290,canal:'fija',distancia:.15,
  antTx:0,antRx:0,adicional:0,clock:'fijo',ppmTx:.5,ppmRx:-.5,fase:0,alpha:.35,span:6,L:40,beta:60,
  periodo:2,stf:16,ltf:32,gap:64,idle:2,media:128,ventana:128,minRun:48,umbral:.5,delta:0,busqueda:150,corregir:true,txOn:true,whitening:true,patron:'pseudo'};
const presets={
  banco:p=>p,borde:p=>({...p,tx:p.modo==='qpsk'?-45:-65}),
  satura:p=>({...p,tx:0,rx:71,perdida:50}),
  ppm:p=>({...p,clock:'ppm',offset:0,ppmTx:.5,ppmRx:-.5,fase:20}),
  libre:p=>({...p,canal:'libre',distancia:30,rx:45}),
};
const num=(label,min,max,step,help='')=>[label,'number',[min,max,step],help];
const opts=(label,values,help='')=>[label,'select',values,help];
const check=(label,help='')=>[label,'checkbox',null,help];
const tabDefs={
  'Trama':q=>[
    ['bits',opts('Bloque de enlace [bit]',[256,512,1024,2048,4096],'64 bits corresponden a cabecera y CRC')],
    ['patron',opts('Datos de prueba',[['pseudo','Pseudoaleatorios'],['ceros','Ceros'],['alternados','Alternados']])],
    ['whitening',check('Whitening CCSDS-255 en TX y RX')],
    ...(q?[
      ['periodo',opts('Período STF [símb.]',[2,4,8],'Separación de las copias que compara el RX')],
      ['stf',opts('Repeticiones STF',[4,8,16,24,32])],
      ['ltf',opts('LTF por mitad [símb.]',[8,16,32,64])],
      ['gap',opts('Guarda [períodos de símbolo]',[0,16,32,64,128])]
    ]:[['idle',opts('Palabras idle de 32 bits',[1,2,3,4])],['beta',num('Índice β [°]',20,85,1,'Reparte potencia entre residual y datos')]]),
    ['alpha',opts('Roll-off α',[.2,.35,.5,.8])],['span',opts('Span del RRC',[4,6,8,10,12])],
    ...(q?[['rb',opts('Tasa binaria [kbit/s]',[256,512,1024,2048,3072])],['sps',opts('Muestras/símbolo',[4,8,12,16])]]:
      [['rb',opts('Tasa binaria [kbit/s]',[16,32,64,128])],['L',opts('Muestras/mitad Manchester',[8,16,24,32,40])]])],
  'Radio':()=>[
    ['fc',num('Portadora [MHz]',400,2500,.1)],
    ['tx',num('Ajuste de TX [dB]',-89.75,0,.25,'Atenuación de RF respecto del máximo')],
    ['backoff',num('Backoff digital [dB]',-18,0,1)],
    ['rx',num('Ganancia RX manual [dB]',-3,71,1)],
    ['pfs',num('Referencia TX a escala completa [dBm]',-10,15,.1,'Supuesto ajustable del presupuesto')],
    ['pfsRx',num('Referencia RX con G = 0 [dBm]',-15,5,.1)],
    ['nf',num('Figura de ruido [dB]',0,15,.1)],['kelvin',num('Temperatura [K]',200,400,1)]],
  'Canal y reloj':()=>[
    ['canal',opts('Modelo de pérdida',[['fija','Pérdida equivalente'],['libre','Espacio libre (Friis)']])],
    ...(p.canal==='fija'?[['perdida',num('Pérdida efectiva [dB]',15,160,.01,'Incluye el efecto global que se calibró en el montaje')]]:
      [['distancia',num('Distancia [m]',.1,2e6,.1)],['antTx',num('Ganancia de antena TX [dBi]',-10,30,.1)],
       ['antRx',num('Ganancia de antena RX [dBi]',-10,30,.1)],['adicional',num('Pérdidas adicionales [dB]',0,50,.1)]]),
    ['clock',opts('Referencias',[['fijo','CFO residual manual'],['ppm','Dos osciladores (ppm)']])],
    ...(p.clock==='ppm'?[['ppmTx',num('Error TX [ppm]',-100,100,.01)],['ppmRx',num('Error RX [ppm]',-100,100,.01)]]:[]),
    ['offset',num('CFO agregado [Hz]',-500000,500000,.01)],['fase',num('Fase inicial [°]',-180,180,1)]],
  'Receptor':q=>[
    ['buffer',opts('Buffer RX [muestras]',[8192,16384,32768,65536,131072,262144,524288])],
    ...(q?[['ventana',opts('Ventana STF [muestras]',[32,64,96,128,192,256,384])],['minRun',opts('Ancho mínimo sobre umbral',[8,16,32,48,64,96])]]:
      [['media',opts('Promedio de residual [bits]',[16,32,64,128,256])],['busqueda',num('Rango de búsqueda CFO ± [kHz]',1,200,1)]]),
    ['umbral',num('Umbral de detección',.1,.95,.05)],
    ['delta',opts('Error de timing [muestras]',[-4,-2,-1,0,1,2,4])],
    ['corregir',check(q?'Compensar CFO y fase':'Compensar CFO y seguir residual')]],
};
let p={},img=null,tab='Trama',captures=0,run=null,timer,trace=null,calKey='';
let instru={punto:'rx',span:3000,centro:0,rbw:30,ref:-55,escala:10,traza:'actual',marker:'A',a:0,b:500};
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');

function aplicar(){
  const modo=$('modo').value,tipo=$('preset').value;
  p=presets[tipo]({...defaults,...configs[modo],modo});
  instru={punto:'rx',span:modo==='qpsk'?3000:500,centro:0,rbw:modo==='qpsk'?30:3,ref:-55,escala:10,traza:'actual',marker:'A',a:0,b:modo==='qpsk'?500:40};
  $('txOn').checked=true;$('medidaOnOff').textContent='';trace=null;calKey='';captures=0;formularios();instrumentos();capturar();
}
function field(id,[label,type,val,help],current){
  const input=type==='number'?'<input type="number" min="'+val[0]+'" max="'+val[1]+'" step="'+val[2]+'" value="'+current+'" data-k="'+id+'">':
    type==='checkbox'?'<input type="checkbox" data-k="'+id+'" '+(current?'checked':'')+'>':
    '<select data-k="'+id+'">'+val.map(v=>{const [key,label]=Array.isArray(v)?v:[v,v];return '<option value="'+key+'" '+(String(key)===String(current)?'selected':'')+'>'+label+'</option>'}).join('')+'</select>';
  return '<label class="ctrl"><span>'+label+(help?'<small>'+help+'</small>':'')+'</span>'+input+'</label>';
}
function formularios(){
  $('paramTabs').innerHTML=Object.keys(tabDefs).map(v=>'<button type="button" data-tab="'+v+'" aria-pressed="'+(v===tab)+'">'+v+'</button>').join('');
  $('campos').innerHTML=tabDefs[tab](p.modo==='qpsk').map(([k,d])=>field(k,d,p[k])).join('');
}
const medidas={
  punto:opts('Medir en',[['rx','Entrada RX'],['tx','Salida TX']]),span:opts('Span [kHz]',[10,25,50,100,200,500,1000,2000,3000,5000,8000]),
  centro:num('Centro relativo [kHz]',-4000,4000,1),rbw:opts('RBW [kHz]',[.1,.3,1,3,10,30,100,300]),
  ref:num('Ref. [dBm]',-160,20,1),escala:opts('dB/div',[5,10,15,20]),
  traza:opts('Traza',[['actual','Actual'],['max','Max hold'],['avg','Promedio']]),
  marker:opts('Marcador',[['A','A'],['B','B']]),a:num('A [kHz]',-10000,10000,.1),b:num('B [kHz]',-10000,10000,.1),
};
function fieldTool(k){return field(k,medidas[k],instru[k]).replace('class="ctrl"','')}
function instrumentos(){
  $('analizador').innerHTML=['punto','span','centro','rbw','ref','escala','traza'].map(fieldTool).join('')+'<button id="borrarTrace">Limpiar traza</button>';
  $('marcadores').innerHTML=['marker','a','b'].map(fieldTool).join('')+'<button id="pico">Buscar pico</button><button id="centrar">Centrar en marcador</button>';
}
function table(headers,rows){
  return '<table><thead><tr>'+headers.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([a,b,c])=>'<tr><th scope="row">'+a+'</th><td class="num">'+b+'</td><td>'+c+'</td></tr>').join('')+'</tbody></table>';
}
function tiles(el,data){
  $(el).innerHTML=data.map(([k,v])=>'<div><span>'+k+'</span><b>'+v+'</b></div>').join('');
}
function capturar(){
  clearTimeout(timer);
  captures++;
  img=ensayo({...p},1970+captures);
  espectro(true);resumen();graficas();
}
function canvas(id){
  const node=$(id),w=node.clientWidth,h=node.clientHeight,d=Math.min(window.devicePixelRatio||1,2);
  if(!w||!h)return null;
  if(node.width!==Math.round(w*d)||node.height!==Math.round(h*d)){node.width=Math.round(w*d);node.height=Math.round(h*d)}
  const c=node.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
  return {c,w,h};
}
function line(c,x0,y0,x1,y1,color){c.strokeStyle=color;c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke()}
function text(c,val,x,y,color=colors.dim,align='left',size=11){c.fillStyle=color;c.textAlign=align;c.font=size+'px ui-monospace, monospace';c.fillText(val,x,y)}
function trazar(c,xs,ys,color){
  c.strokeStyle=color;c.lineWidth=1.6;c.beginPath();let active=false;
  xs.forEach((x,i)=>{const y=ys[i];if(y===null||!Number.isFinite(y)){active=false;return}if(active)c.lineTo(x,y);else c.moveTo(x,y);active=true});c.stroke();c.lineWidth=1;
}
function lecturaEspectro(){
  const {g,b,tx,adc}=img,esTx=instru.punto==='tx',a=esTx?tx:adc,n=a.length;
  const rbw=Math.max(instru.rbw*1000,g.fs/n);
  const offset=esTx?b.picos:b.fsrx;
  const bins=Array.from({length:601},(_,i)=>(instru.centro+(i/600-.5)*instru.span)*1000);
  const levels=bins.map(f=>{
    if(esTx&&!p.txOn)return Math.abs(f)<g.fs/2?lin(-174)*rbw:null;
    const x=integrado(a,g.fs,rbw,f);return x===null?null:x*lin(offset);
  });
  return {bins,levels,rbw};
}
function espectro(nueva=false){
  if(!img)return;
  const view=canvas('espectro');if(!view)return;
  const raw=lecturaEspectro(),{c,w,h}=view,{bins,levels,rbw}=raw;
  const mode=instru.traza,key=[instru.punto,instru.centro,instru.span,rbw,mode,img.g.fs].join('|');
  if(!trace||calKey!==key){trace={n:1,data:levels.slice()};calKey=key}
  else if(nueva&&(mode==='max'||mode==='avg')){trace.n++;trace.data=trace.data.map((v,i)=>v===null||levels[i]===null?levels[i]:mode==='max'?Math.max(v,levels[i]):v+(levels[i]-v)/trace.n)}
  const values=mode==='actual'?levels:trace.data;
  const x=63,y=15,W=w-81,H=h-49,top=instru.ref,bottom=top-8*instru.escala;
  const start=bins[0],end=bins.at(-1),X=f=>x+(f-start)/(end-start)*W,Y=v=>y+(top-v)/(top-bottom)*H;
  for(let i=0;i<=8;i++){
    const v=top-i*instru.escala,Yi=Y(v);line(c,x,Yi,x+W,Yi,colors.grid);
    text(c,format(v,0),x-7,Yi+4,colors.dim,'right');
  }
  for(let i=0;i<=6;i++){
    const f=start+(end-start)*i/6,xx=X(f);
    line(c,xx,y,xx,y+H,colors.grid);text(c,format(f/1000,1),xx,y+H+17,colors.dim,'center');
  }
  c.save();c.translate(12,y+H/2);c.rotate(-Math.PI/2);text(c,'Potencia en RBW [dBm]',0,0,colors.dim,'center');c.restore();
  text(c,'Frecuencia relativa a '+format(p.fc,3)+' MHz [kHz]',x+W/2,h-3,colors.dim,'center');
  c.save();c.beginPath();c.rect(x,y,W,H);c.clip();
  trazar(c,bins.map(X),values.map(v=>v===null?null:Y(db(v))),colors.gold);
  const marks=[instru.a,instru.b].map((k,j)=>{
    const i=Math.round((k*1000-start)/(end-start)*600),v=values[i];
    if(v==null)return null;
    const xx=X(k*1000),yy=Y(db(v));
    line(c,xx,y,xx,y+H,j?colors.pink:colors.blue);text(c,j?'B':'A',xx+4,Math.max(y+13,Math.min(y+H-3,yy-6)),j?colors.pink:colors.blue);
    return db(v);
  });
  c.restore();
  tiles('lecturas',[['A',marks[0]===null?'Fuera de pantalla':format(marks[0])+' dBm'],['B',marks[1]===null?'Fuera de pantalla':format(marks[1])+' dBm'],
    ['Δf B−A',format(instru.b-instru.a)+' kHz'],['Δ nivel B−A',marks.every(Number.isFinite)?format(marks[1]-marks[0])+' dB':'—']]);
  const fuera=Math.max(Math.abs(start),Math.abs(end))>img.g.fs/2;
  $('specLeyenda').innerHTML=leyendaTraza([[colors.gold,'Traza '+{actual:'actual',max:'max hold',avg:'promedio'}[mode]],[colors.blue,'Marcador A'],[colors.pink,'Marcador B']]);
  $('specInfo').textContent='RBW efectiva '+format(rbw/1000,3)+' kHz.'+(fuera?' La captura solo cubre ±'+format(img.g.fs/2000,1)+' kHz.':'')
    +(img.rx.clipped>.001&&instru.punto==='rx'?' Hay recorte en el ADC; este espectro incluye sus efectos.':'');
  $('sweepCount').textContent='Captura '+captures+(mode==='actual'?'':' · '+trace.n+' acumuladas');
  $('espectro').onclick=e=>{
    const k=(start+(e.offsetX-x)/W*(end-start))/1000,id=instru.marker.toLowerCase();
    if(e.offsetX<x||e.offsetX>x+W)return;
    instru[id]=Math.round(k*10)/10;$('marcadores').querySelector('[data-k="'+id+'"]').value=instru[id];espectro();
  };
  return {bins,values};
}
function resumen(){
  const {g,b,t,r,rx,b99}=img,q=g.q,porcentaje=x=>format(x*100,2)+' %';
  const fields=q?[['STF',g.stf*g.L,colors.gold],['LTF',g.ltf*g.L,colors.pink],['Carga',g.payload,colors.blue],['Guarda',g.guard,colors.dim]]:
    [['Idle',p.idle*32*g.L*2,colors.gold],['ASM',24*g.L*2,colors.pink],['Carga',g.payload,colors.blue]];
  $('trama').innerHTML=fields.filter(f=>f[1]).map(([k,n,c])=>'<i title="'+k+' · '+n+' muestras" style="width:'+100*n/g.N+'%;background:'+c+'"></i>').join('');
  $('etiquetas').innerHTML=fields.map(([k,n,c])=>'<span><i style="background:'+c+'"></i>'+k+' · '+format(n,0)+' muestras</span>').join('');
  $('medidasTrama').innerHTML=table(['Indicador','Valor','Lectura'],[
    ['Carga útil máxima',format(p.bits-64,0)+' bit',format(g.eficiencia*100,1)+' % del tiempo equivalente de bits dentro de la trama'],
    ['Trama completa',format(g.N,0)+' muestras',format(g.tiempo*1000,3)+' ms'+(q?' con guarda':'')],
    ['Reloj de muestras',format(g.fs/1e6,3)+' MS/s',format(g.Rb/1000,0)+' kbit/s de tasa bruta'],
    ['Banda TX',format(g.ancho/1000,2)+' kHz',format(b99/1000,2)+' kHz de B99 sobre IQ '+(q?'completa':'de datos')+' calculada'],
    ['Captura RX',format(p.buffer,0)+' muestras',format(p.buffer/g.fs*1000,3)+' ms; el inicio del buffer varía respecto de la trama'],
    ...(q?[['Rango CFO por STF','±'+format(g.fs/(2*g.delay)/1000,2)+' kHz','Fino por separación de LTF: ±'+format(g.fs/(2*p.ltf*g.L)/1000,2)+' kHz']]:[])
  ]);
  const notas=[];
  if(p.canal==='libre'&&p.distancia<g.lambda)notas.push('Estás por debajo de una longitud de onda. Usá pérdida equivalente para representar el acople de banco.');
  if(q&&p.ventana>=g.stf*g.L-g.delay)notas.push('Acortá la ventana STF o aumentá las repeticiones. La ventana con su retardo excede el tramo repetido.');
  if(q&&p.minRun>g.stf*g.L-g.delay-p.ventana+1)notas.push('El mínimo de muestras consecutivas supera el plateau geométrico ideal.');
  if(p.buffer<g.necesita)notas.push('El buffer es más corto que la porción necesaria de una trama. Aumentalo o bajá el tamaño del bloque.');
  if(rx.clipped>0)notas.push('Hay recorte en '+porcentaje(rx.clipped)+' de las muestras. Bajá ganancia RX, TX o el nivel digital y compará.');
  if(p.modo==='man'&&g.fs<1e6)notas.push('Fs baja para este montaje de SDR. El forward físico usó 2,56 MS/s.');
  if(q&&Math.abs(b.cfo)>g.fs/(2*g.delay))notas.push('CFO fuera del rango sin ambigüedad del STF. Probá un período más corto o ajustá el LO.');
  if(!q&&Math.abs(b.cfo)>Math.min(g.fs/2,p.busqueda*1000))notas.push('CFO fuera del rango de búsqueda de la residual. Ajustá la frecuencia de referencia.');
  if(r.motivo&&p.txOn)notas.push(r.motivo);
  if(!p.txOn)notas.push('TX apagado. Usá esta captura para ubicar el piso de ruido dentro de la RBW.');
  if(r.bits&&!r.crc)notas.push('La trama se encontró, pero el CRC o la cabecera rechazaron la copia. Mirá la BER de la detección y lo que pasó con CFO, timing y potencia.');
  if(!notas.length)notas.push('Trama localizada. Podés bajar TX, achicar el buffer o desactivar la corrección para comparar qué cambia primero.');
  $('hallazgos').innerHTML=notas.map(n=>'<p>'+esc(n)+'</p>').join('');
  $('estado').textContent=r.bits?(r.crc?'CRC válido':'CRC rechazado'):'Sin carga comparable';
  $('modoDet').textContent=p.corregir?'Corrección activa':'Corrección apagada';
  tiles('resultados',[['CFO impuesto',format(b.cfo,2)+' Hz'],['Estimación'+(q?' STF':''),r.marks.cfo==null?'—':format(r.marks.cfo,2)+' Hz'],
    ['BER observada',r.bits?GraficaSDR.prob(r.errores/r.bits):'—'],['EVM con referencia conocida',r.bits?porcentaje(r.evm):'—']]);
  $('detInfo').textContent=(q?'Métrica STF con retardo de '+g.delay+' muestras.':'Correlación del patrón idle + ASM después de extraer la residual.')
    +(r.marks.ltf!=null?' Inicio LTF estimado: muestra '+format(r.marks.ltf,0)+'.':'')
    +(r.marks.peak!=null?' Pico de plantilla: '+format(r.marks.peak,3)+'.':'');
  $('detLeyenda').innerHTML=leyendaTraza([[colors.blue,q?'Métrica STF':'Correlación idle + ASM'],[colors.gold,'Umbral','dash'],
    ...(r.marks.inicio!=null?[[colors.green,q?'Candidato STF':'Inicio estimado']]:[]),
    ...(r.marks.ltf!=null?[[colors.pink,'Inicio LTF']]:[])]);
  $('decisionLeyenda').innerHTML=leyendaTraza([[colors.blue,'Muestras decididas'],[colors.gold,'Puntos ideales','hollow']]);
  $('decisionInfo').textContent=r.bits?(format(r.errores,0)+' errores en '+format(r.bits,0)+' bits de esta captura. '+(q?'CFO fino estimado: '+format(r.marks.fine,1)+' Hz.':' umbral sobre Q.')+' EVM referida a los símbolos conocidos del banco virtual.'):(r.motivo||'Sin datos.');
  $('origenPerdida').textContent=(p.canal==='libre'?'Friis · campo lejano':'Pérdida equivalente')+(p.txOn?'':' · TX apagado, cálculo de referencia');
  $('presupuesto').innerHTML=table(['Punto o término','Valor','Cómo se obtiene'],[
    ['Pico de referencia TX',format(p.pfs)+' dBm','Calibración supuesta del tono complejo a fondo de escala con TX en 0 dB.'],
    ['Nivel TX equivalente al pico',format(b.picos)+' dBm','Referencia + ajuste RF TX + backoff digital. El pico DAC corresponde a '+format(Math.round(16384*10**(p.backoff/20)),0)+' cuentas por componente.'],
    ['Factor de forma activo / período',format(db(t.activa))+' / '+format(db(t.media))+' dB','Potencia de la IQ sobre la escala de pico, primero sin la guarda y luego usando toda la trama.'],
    ['Potencia activa TX / media periódica',format(b.ptx)+' / '+format(b.ptxMedia)+' dBm','Nivel equivalente al pico + factor de forma de cada ventana.'],
    ['Longitud de onda',format(g.lambda,3)+' m','λ = c/fc.'],
    ['Pérdida neta',format(b.L)+' dB',p.canal==='libre'?'Friis '+format(b.fspl)+' dB − ganancias de antena + pérdidas adicionales.':'Valor equivalente de montaje. Las antenas y el acople quedan incluidos en el ajuste.'],
    ['Potencia activa RX',format(b.prx)+' dBm','Potencia activa TX − pérdida neta. Referida a la entrada, antes de la ganancia RX.'],
    ['Entrada para fondo de escala ADC',format(b.fsrx)+' dBm','Referencia RX con ganancia 0 − ganancia RX.'],
    ['Pico ADC previsto',format(b.adc)+' dBFS','Pico equivalente TX − pérdida − referencia de fondo de escala RX.'],
    ['Ruido térmico / cuantización',format(b.nt)+' / '+format(b.nq)+' dBm','Térmico integrado sobre Fs. Cuantización ideal de ADC de 12 bits referida a la entrada.'],
    ['N₀ total estimada',format(b.n0)+' dBm/Hz','Sumamos ambas potencias de ruido en lineal y dividimos por Fs.'],
    ['Eb/N₀ total / rama de datos',format(b.eb)+' / '+format(b.ebData)+' dB','PRX activa − N₀ − 10 log₁₀(Rb). En Manchester, la rama útil recibe sin²β de esa energía.'],
    ['Reloj diferencial',format(b.sro*1e6,3)+' ppm','Con el selector de dos osciladores cambia CFO y acumulación de error de muestreo.'],
  ]);
  const k=q?'qpsk':'man',puntos=BARRIDO_S1[k].banco;
  const v=puntos.reduce((a,b)=>Math.abs(a[0]-p.tx)<=Math.abs(b[0]-p.tx)?a:b);
  $('bancoArchivado').innerHTML='<p class="small">Referencia S1 más cercana por ajuste TX. Captura física a 915 MHz, hardware y formato utilizados en ese ensayo.</p>'+
    table(['Dato','Valor','Origen'],[['TX archivado',v[0]+' dB','Banco físico S1'],['Detecciones',v[1]+' / '+v[2],'Lecturas con trama'],
      ['Errores / bits',v[4]?format(v[3],0)+' / '+format(v[4],0):'—','Solo bits comparados'],
      ['Eb/N₀ por EVM / potencia',format(v[5])+' / '+format(v[6])+' dB','Dos estimaciones archivadas']]);
}
function leyendaTraza(items){
  return items.map(([color,etiqueta,style=''])=>`<span><i class="${style}" style="--swatch:${color}"></i>${etiqueta}</span>`).join('');
}
function graficas(){
  if(!img)return;
  const det=canvas('deteccion'),co=canvas('constelacion'),{r}=img;
  if(det){
    const {c,w,h}=det,x=60,y=14,W=w-77,H=h-57,vs=r.metrics,n=vs.length?(r.marks?.ltf!=null?Math.min(vs.length,r.marks.ltf+400):Math.max(2,vs.length)):2;
    const Y=v=>y+H*(1-v)/1.15;
    for(const v of [0,.25,.5,.75,1]){line(c,x,Y(v),x+W,Y(v),colors.grid);text(c,format(v,2),x-4,Y(v)+3,colors.dim,'right')}
    c.setLineDash([4,3]);line(c,x,Y(p.umbral),x+W,Y(p.umbral),colors.gold);c.setLineDash([]);
    const pts=Array.from({length:Math.min(n,900)},(_,i)=>i);
    const indices=pts.map(i=>Math.round(i*(n-1)/Math.max(1,pts.length-1)));
    if(vs.length)trazar(c,indices.map(i=>x+W*i/(n-1)),indices.map(i=>Y(Math.max(-.12,Math.min(1,vs[i])))),colors.blue);
    for(const [k,col] of [['inicio',colors.green],['ltf',colors.pink]])if(r.marks[k]!=null&&r.marks[k]<n){const xx=x+W*r.marks[k]/(n-1);line(c,xx,y,xx,y+H,col);text(c,k,xx+3,y+11,col)}
    for(let k=0;k<=4;k++)text(c,format(Math.round((n-1)*k/4),0),x+W*k/4,y+H+15,colors.dim,'center',10);
    text(c,'Índice de muestra en el buffer [muestras]',x+W/2,h-6,colors.dim,'center');
    c.save();c.translate(13,y+H/2);c.rotate(-Math.PI/2);
    text(c,img.g.q?'Métrica STF normalizada':'Correlación normalizada',0,0,colors.dim,'center');c.restore();
  }
  if(co){
    const {c,w,h}=co,x=w/2,y=(h-20)/2,R=Math.min(w/2-31,(h-20)/2-13);
    line(c,x-R,y,x+R,y,colors.dim);line(c,x,y-R,x,y+R,colors.dim);
    for(const v of [-1,0,1]){
      const q=v*R/1.6;
      line(c,x+q,y-3,x+q,y+3,colors.dim);text(c,v,x+q,y+13,colors.dim,'center',10);
      if(v){line(c,x-3,y-q,x+3,y-q,colors.dim);text(c,v,x-6,y-q+3,colors.dim,'right',10)}
    }
    text(c,'I normalizada',x,h-4,colors.dim,'center');
    c.save();c.translate(Math.max(13,x-R-16),y);c.rotate(-Math.PI/2);text(c,'Q normalizada',0,0,colors.dim,'center');c.restore();
    const ideals=img.g.q?[[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]]:[[0,1],[0,-1]];
    ideals.forEach(([a,b])=>{c.strokeStyle=colors.gold;c.beginPath();c.arc(x+a*R/1.6,y-b*R/1.6,5,0,Math.PI*2);c.stroke()});
    c.save();c.beginPath();c.rect(x-R,y-R,2*R,2*R);c.clip();c.fillStyle='#65cde588';
    r.constelacion.forEach(([a,b])=>c.fillRect(x+a*R/1.6-1,y-b*R/1.6-1,2,2));c.restore();
  }
}
function cambiar(e,state){
  const {target:t}=e,k=t.dataset.k;if(!k)return;
  if(t.type==='number'){
    if(t.value===''||!Number.isFinite(t.valueAsNumber))return;
    t.value=String(Math.max(+t.min,Math.min(+t.max,t.valueAsNumber)));
  }
  const value=t.type==='checkbox'?t.checked:isNaN(Number(t.value))?t.value:Number(t.value);
  state[k]=value;
  return k;
}
$('modo').onchange=aplicar;$('preset').onchange=aplicar;$('reset').onclick=aplicar;
$('paramTabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(b){tab=b.dataset.tab;formularios();$('paramTabs').querySelector('[aria-pressed=true]').focus()}};
$('campos').onchange=e=>{const k=cambiar(e,p);if(!k)return;if(k==='canal'||k==='clock')formularios();$('medidaOnOff').textContent='';trace=null;clearTimeout(timer);timer=setTimeout(capturar,45)};
$('txOn').onchange=e=>{p.txOn=e.target.checked;trace=null;capturar()};
$('analizador').onchange=e=>{const k=cambiar(e,instru);if(k)espectro()};
$('analizador').onclick=e=>{if(e.target.id==='borrarTrace'){trace=null;espectro()}};
$('marcadores').onchange=e=>{if(cambiar(e,instru))espectro()};
$('marcadores').onclick=e=>{
  const id=instru.marker.toLowerCase();
  if(e.target.id==='centrar'){instru.centro=Math.max(-4000,Math.min(4000,Math.round(instru[id])));instrumentos();espectro()}
  if(e.target.id==='pico'){
    const {bins,values}=espectro();let i=-1;
    values.forEach((v,j)=>{if(v!==null&&(i<0||v>values[i]))i=j});
    if(i>=0){instru[id]=Math.round(bins[i]/100)/10;instrumentos();espectro()}
  }
};
$('paso').onclick=capturar;
$('correr').onclick=()=>{
  if(run){clearInterval(run);run=null}else {capturar();run=setInterval(capturar,1250)}
  $('correr').setAttribute('aria-pressed',String(!!run));$('correr').textContent=run?'Pausar barrido':'Barrido continuo';
};
$('medirOnOff').onclick=()=>{
  const m=BancoSDR.medirOnOff(p,img,6000+captures);
  const nivel=(v,u)=>v===null?'—':format(v,2)+' '+u;
  $('medidaOnOff').innerHTML=table(['Medición sobre IQ virtual','Valor','Cómo se lee'],[
    ['TX encendido',nivel(m.encendido,'dBm'),'Promedio de señal y ruido de toda la captura.'],
    ['TX apagado',nivel(m.apagado,'dBm'),'Ruido con la misma ganancia y el mismo ancho de muestras.'],
    ['Señal activa por diferencia',nivel(m.pactiva,'dBm'),'Resta de potencias en lineal y corrección por factor activo de trama.'],
    ['Eb/N₀ por potencia',nivel(m.eb,'dB'),'Relación señal activa/ruido de la captura × Fs/Rb.']
  ])+(m.clipped>0?'<p class="small">La captura encendida tiene recorte. La diferencia pierde la proporcionalidad con la potencia de entrada.</p>':
    m.pactiva===null?'<p class="small">Las lecturas no permiten resolver un exceso de potencia positivo.</p>':'');
};
$('referencias-anritsu').onclick=e=>{
  const preset=e.target.closest('[data-instrumento]')?.dataset.instrumento;
  if(!preset)return;
  $('modo').value=preset==='man'?'man':'qpsk';
  $('preset').value='banco';aplicar();
  if(preset==='qpsk')Object.assign(instru,{span:2000,rbw:30,a:-700,b:700});
  if(preset==='man')Object.assign(instru,{span:500,rbw:3,a:0,b:43.2});
  if(preset==='ruido'){
    Object.assign(instru,{span:2000,rbw:300,ref:-45,a:-100,b:100});
    p.txOn=false;$('txOn').checked=false;
  }
  trace=null;instrumentos();capturar();
  $('analizador-principal').scrollIntoView({block:'start'});
};
new ResizeObserver(()=>{espectro();graficas()}).observe($('espectro'));
const rutaAnalizador=new URLSearchParams(location.search);
if(['qpsk','man'].includes(rutaAnalizador.get('enlace')))$('modo').value=rutaAnalizador.get('enlace');
const archivoRecorrido=rutaAnalizador.get('vista')==='estudio'?'recorrido-sdr.html':'index.html';
const capVolver=rutaAnalizador.get('cap');
$('volverSdr').href=archivoRecorrido+'?enlace='+$('modo').value+(/^\d+$/.test(capVolver??'')?'#cap-'+capVolver:'');
aplicar();
