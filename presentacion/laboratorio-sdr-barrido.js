/* Comparación repetida sobre una copia de la configuración de radio. */
'use strict';
(()=>{
  const params={
    tx:{label:'Ajuste RF TX [dB]',min:-89.75,max:0,step:.25,rango:q=>q?[-55,-25]:[-75,-45]},
    rx:{label:'Ganancia RX [dB]',min:-3,max:71,step:1,rango:()=>[30,71]},
    backoff:{label:'Backoff [dB]',min:-18,max:0,step:1,rango:()=>[-18,0]},
    perdida:{label:'Pérdida equivalente [dB]',min:15,max:160,step:1,rango:()=>[50,120]},
    distancia:{label:'Distancia en espacio libre [m]',min:.1,max:2000000,step:.1,rango:()=>[30,300],log:true},
    offset:{label:'CFO agregado [Hz]',min:-500000,max:500000,step:1,rango:()=>[0,5000]},
    delta:{label:'Desplazamiento de timing [muestras]',values:[-4,-2,-1,0,1,2,4]},
    bits:{label:'Tamaño de bloque [bit]',values:[256,512,1024,2048,4096]},
    buffer:{label:'Buffer RX [muestras]',values:[8192,16384,32768,65536,131072,262144,524288]},
    alpha:{label:'Roll-off α',values:[.2,.35,.5,.8]},
    span:{label:'Span RRC',values:[4,6,8,10,12]},
    stf:{label:'Repeticiones STF',values:[4,8,16,24,32],q:true},
    periodo:{label:'Período STF [símb.]',values:[2,4,8],q:true},
    ltf:{label:'Largo por mitad LTF [símb.]',values:[8,16,32,64],q:true},
    gap:{label:'Guarda [períodos de símbolo]',values:[0,16,32,64,128],q:true},
    beta:{label:'Índice β [°]',min:20,max:85,step:1,rango:()=>[30,80],q:false},
    idle:{label:'Palabras idle de 32 bits',values:[1,2,3,4],q:false},
  };
  let barrido=null;
  const input=id=>+$(id).value;
  const percent=v=>format(100*v,2)+' %';
  const {prob:sci,decada,exponente}=GraficaSDR;
  const nice=v=>format(v,Math.abs(v)<1?3:2);
  function camposBarrido(){
    const before=$('eParametro').value,q=p.modo==='qpsk';
    $('eParametro').innerHTML=Object.entries(params).filter(([,v])=>v.q===undefined||v.q===q)
      .map(([k,v])=>`<option value="${k}">${v.label}</option>`).join('');
    if(params[before]&&(params[before].q===undefined||params[before].q===q))$('eParametro').value=before;
    rangoBarrido();
  }
  function rangoBarrido(){
    const v=params[$('eParametro').value];
    $('ePuntos').disabled=!!v.values||!!barrido?.activo;
    if(v.values){$('eRango').innerHTML='<p class="small">Puntos: '+v.values.map(k=>format(k,3)).join(' · ')+'</p>';return}
    const [a,b]=v.rango(p.modo==='qpsk');
    const etiqueta=(label,id,val)=>`<label>${label} <input id="${id}" type="number" min="${v.min}" max="${v.max}" step="${v.step}" value="${val}"></label>`;
    $('eRango').innerHTML=etiqueta('Desde','eDesde',a)+etiqueta('Hasta','eHasta',b)+(v.log?'<span class="small">Espaciado logarítmico en distancia.</span>':'');
  }
  function puntos(k){
    const v=params[k];
    if(v.values)return v.values;
    const a=input('eDesde'),b=input('eHasta');
    if(!$('eDesde').value||!$('eHasta').value||!Number.isFinite(a)||!Number.isFinite(b)||a<v.min||b>v.max||a>=b)return [];
    const n=input('ePuntos');
    return Array.from({length:n},(_,i)=>{
      const f=i/(n-1);
      return +(v.log?a*(b/a)**f:a+(b-a)*f).toPrecision(9);
    });
  }
  function awgn(eb){
    const t=Math.sqrt(10**(eb/10)),u=1/(1+.3275911*t);
    return Math.max(1e-300,.5*Math.exp(-t*t)*u*(.254829592+u*(-.284496736+u*(1.421413741+u*(-1.453152027+u*1.061405429)))));
  }
  function fila(x,cfg,modelo){
    const {b,g}=modelo;
    return {x,eb:b.eb,ref:awgn(b.ebData),prx:b.prx,util:Math.round(cfg.bits-64)/g.tiempo/1000,
      intentos:0,completas:0,crc:0,bits:0,errores:0,evm:0,recorte:0};
  }
  function registrar(f,{r,rx}){
    f.intentos++;
    f.recorte+=rx.clipped;
    if(!r.bits)return;
    f.completas++;
    f.crc+=Number(r.crc);
    f.bits+=r.bits;f.errores+=r.errores;f.evm+=r.evm*r.evm*r.bits;
  }
  const col=[
    ['ber','BER observada',colors.blue,f=>f.bits?f.errores/f.bits:null],
    ['ref','AWGN ideal · Q(√(2γ datos))',colors.dim,f=>f.ref],
    ['completas','Tramas demoduladas',colors.blue,f=>f.completas/f.intentos],
    ['crc','Aceptadas por CRC',colors.green,f=>f.crc/f.intentos],
    ['rechazo','Rechazadas por CRC',colors.gold,f=>(f.completas-f.crc)/f.intentos],
    ['sin','Sin trama completa',colors.pink,f=>1-f.completas/f.intentos],
    ['evm','EVM RMS',colors.blue,f=>f.bits?Math.sqrt(f.evm/f.bits):null],
    ['adc','Muestras recortadas',colors.pink,f=>f.recorte/f.intentos],
    ['tasa','Tasa útil ideal estimada',colors.green,f=>f.util*f.crc/f.intentos],
  ];
  const porMetrica={ber:['ber','ref'],rx:['completas','crc','rechazo','sin'],evm:['evm'],adc:['adc'],tasa:['tasa']};
  const leyenda=(serie,ber)=>'<span class="legend">'+serie.map(([k,n,c])=>`<span><i class="${k==='ref'?'dash':''}" style="--swatch:${c}"></i>${n}</span>`).join('')
    +(ber?'<span>▼ 0 errores en N bits · marca en 1/N</span>':'')+'</span>';
  function tablaBarrido(){
    if(!barrido?.filas.length){$('eTabla').innerHTML='';return}
    const h=[params[barrido.k].label,'Eb/N₀ ruido','Pᵣₓ (dBm)','Completas','CRC válidos','Rechazadas CRC','Sin carga','Errores / bits','BER','EVM','Recorte','Tasa útil ideal'];
    const rows=barrido.filas.map(f=>{
      return [nice(f.x),nice(f.eb)+' dB',nice(f.prx),f.completas+'/'+f.intentos,f.crc+'/'+f.intentos,f.completas-f.crc,
        f.intentos-f.completas,f.bits?format(f.errores,0)+' / '+format(f.bits,0):'—',
        f.bits?(f.errores?sci(f.errores/f.bits):'0 (< '+sci(1/f.bits)+')'):'—',
        f.bits?percent(Math.sqrt(f.evm/f.bits)):'—',percent(f.recorte/f.intentos),nice(f.util*f.crc/f.intentos)+' kbit/s'];
    });
    $('eTabla').innerHTML='<table class="ctable"><thead><tr>'+h.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(r=>'<tr><th scope="row">'+r[0]+'</th>'+r.slice(1).map(c=>'<td class="num">'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
  function dibujar(){
    const view=canvas('eGrafica');if(!view)return;
    const {c,w,h}=view,met=$('eMetrica').value,useq=$('eX').value==='eb',l=69,r=19,y=14,H=h-62,W=w-l-r;
    if(!barrido?.filas.length){text(c,'Los resultados aparecen al terminar el primer punto.',l,y+32);$('eLectura').textContent='';return}
    const Xkey=f=>useq?f.eb:f.x,fs=[...barrido.filas].sort((a,b)=>Xkey(a)-Xkey(b)),series=col.filter(([k])=>porMetrica[met].includes(k));
    const fold=barrido.k==='distancia'&&!useq?Math.log10:v=>v;
    const mapx=f=>fold(Xkey(f));
    const xf0=mapx(fs[0]),xf1=mapx(fs.at(-1)),minx=xf0===xf1?xf0-.5:xf0,maxx=xf0===xf1?xf1+.5:xf1;
    const X=f=>l+W*(mapx(f)-minx)/(maxx-minx);
    const ber=met==='ber',one=met==='rx'||met==='adc';
    const yvals=series.flatMap(([, , ,get])=>fs.map(get)).filter(v=>v!==null);
    const powerFloor=ber?exponente(fs.flatMap(f=>f.bits?[f.errores?f.errores/f.bits:1/f.bits]:[])):0;
    const ymax=ber?1:one?1:Math.max(met==='evm'?.1:1,Math.ceil(Math.max(0,...yvals)*10)/10);
    const ylog=v=>Math.max(powerFloor,Math.log10(Math.max(v,1e-12)));
    const Y=v=>y+H*(1-(ber?(ylog(v)-powerFloor)/(-powerFloor):v/ymax));
    const ys=ber?Array.from({length:-powerFloor+1},(_,i)=>[10**(-i),decada(-i)]):
      [0,.25,.5,.75,1].map(k=>[k*ymax,met==='tasa'?nice(k*ymax):percent(k*ymax)]);
    ys.forEach(([v,label])=>{const yy=Y(v);line(c,l,yy,l+W,yy,colors.grid);text(c,label,l-6,yy+4,colors.dim,'right',10)});
    const yTitle={ber:'BER · probabilidad de error',rx:'Capturas [%]',evm:'EVM RMS [%]',adc:'Muestras recortadas [%]',tasa:'Tasa útil ideal [kbit/s]'};
    c.save();c.translate(14,y+H/2);c.rotate(-Math.PI/2);text(c,yTitle[met],0,0,colors.dim,'center');c.restore();
    const ticks=fs.filter((_,i)=>fs.length<=6||i%2===0);
    let lastX=-Infinity;
    ticks.forEach(f=>{const xx=X(f);if(xx-lastX<48)return;lastX=xx;line(c,xx,y,xx,y+H,colors.grid);text(c,nice(Xkey(f)),xx,y+H+17,colors.dim,'center',10)});
    text(c,useq?'Eb/N₀ previsto por ruido [dB]':params[barrido.k].label,l+W/2,h-5,colors.dim,'center',11);
    c.save();c.beginPath();c.rect(l-5,y-4,W+10,H+8);c.clip();
    series.forEach(([name,,color,get])=>{
      const vals=fs.map(f=>{const v=get(f);return v===null||name==='ber'&&v===0?null:Y(v)});
      if(name==='ref')c.setLineDash([4,4]);
      trazar(c,fs.map(X),vals,color);c.setLineDash([]);
      fs.forEach(f=>{
        const v=get(f),xx=X(f);
        if(v===null||name==='ref')return;
        if(name==='ber'){
          if(v===0){const yb=Y(1/f.bits);c.fillStyle=color;c.beginPath();c.moveTo(xx,yb+5);c.lineTo(xx-4,yb-3);c.lineTo(xx+4,yb-3);c.fill();return}
        }
        c.fillStyle=color;c.beginPath();c.arc(xx,Y(v),3.1,0,Math.PI*2);c.fill();
      });
    });
    c.restore();
    const notas=met==='ber'?'BER en escala logarítmica. ▼ con cero errores marca 1/N (N = bits comparados), la resolución de la medición. No se da intervalo de confianza: los errores se agrupan por trama.':
      met==='rx'?'Los cuatro porcentajes usan todas las capturas. Las aceptadas y rechazadas suman las tramas demoduladas completas.':
      met==='tasa'?'Bits útiles por duración de trama, ponderados por la fracción de CRC aceptados. Esta estimación no incluye demoras de software ni protocolo de entrega.':'';
    $('eLectura').innerHTML=leyenda(series,ber)+(notas?'<span>'+notas+'</span>':'')
      +(useq&&xf0===xf1?'<span>El Eb/N₀ previsto coincide en todos los puntos. Elegí «Parámetro barrido» para separarlos.</span>':'');
  }
  function activo(si){
    ['eParametro','eReps','eCorrer'].forEach(i=>$(i).disabled=si);
    $('ePuntos').disabled=si||!!params[$('eParametro').value].values;
    $('eCancelar').disabled=!si;
    $('eRango').querySelectorAll('input').forEach(i=>i.disabled=si);
  }
  function done(state,mensaje){
    state.activo=false;activo(false);if(state.modo!==p.modo)camposBarrido();
    $('eEstado').textContent=mensaje;tablaBarrido();dibujar();
  }
  function estadoConfig(cfg,k,n,reps){
    return `${cfg.modo==='qpsk'?'Retorno QPSK':'Forward Manchester'} · ${n} puntos × ${reps} capturas · ${params[k].label} · ${format(cfg.fc,3)} MHz · ${cfg.bits} bits/bloque · ${k==='rx'?'RX variable':'RX '+cfg.rx+' dB'} · ${k==='tx'?'TX variable':'TX '+cfg.tx+' dB'} · ${cfg.txOn?'TX activo':'TX apagado'}. ${k==='distancia'?'Se aplica Friis; la elección de distancia supone campo lejano. ':k==='perdida'?'Se aplica pérdida equivalente. ':''}Los parámetros fijos son los del inicio del barrido.`;
  }
  function ejecutar(){
    const k=$('eParametro').value,xs=puntos(k),reps=input('eReps');
    if(!xs.length){$('eEstado').textContent='Ingresá un rango ascendente dentro de los límites del control.';return}
    if($('correr').getAttribute('aria-pressed')==='true')$('correr').click();
    const fixed={...p,...(k==='distancia'?{canal:'libre'}:k==='perdida'?{canal:'fija'}:{})};
    const state={k,modo:fixed.modo,filas:[],activo:true,cancelado:false};
    barrido=state;activo(true);
    $('eProgreso').max=xs.length*reps;$('eProgreso').value=0;
    $('eConfig').textContent=estadoConfig(fixed,k,xs.length,reps);
    tablaBarrido();dibujar();
    let j=0,i=0,cfg=null,modelo=null,f=null;
    function paso(){
      if(state.cancelado){done(state,'Detenido · '+state.filas.length+' puntos completos');return}
      if(j>=xs.length){done(state,'Listo · '+state.filas.length+' puntos y '+xs.length*reps+' capturas');return}
      try{
        if(i===0){cfg={...fixed,[k]:xs[j]};modelo=BancoSDR.preparar(cfg);f=fila(xs[j],cfg,modelo)}
        registrar(f,BancoSDR.probar(cfg,modelo,7100+i));
        i++;
        $('eProgreso').value=j*reps+i;
        $('eEstado').textContent='Punto '+(j+1)+' de '+xs.length+' · captura '+i+' de '+reps;
        if(i===reps){state.filas.push(f);j++;i=0;tablaBarrido();dibujar()}
        setTimeout(paso,0);
      }catch(error){console.error(error);done(state,'El cálculo se interrumpió · '+state.filas.length+' puntos completos.')}
    }
    setTimeout(paso,0);
  }
  $('eParametro').onchange=rangoBarrido;$('eCorrer').onclick=ejecutar;
  $('eCancelar').onclick=()=>{if(barrido)barrido.cancelado=true};
  $('eMetrica').onchange=$('eX').onchange=dibujar;
  $('modo').addEventListener('change',()=>{if(!barrido?.activo)camposBarrido()});
  new ResizeObserver(dibujar).observe($('eGrafica'));
  camposBarrido();dibujar();
})();
