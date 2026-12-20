/* Escalas y símbolos compartidos por los gráficos BER. */
const GraficaSDR=(()=>{
  const sup=v=>String(v).replace(/-/g,'⁻').replace(/\d/g,d=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
  const decada=e=>e===0?'1':'10'+sup(e);
  const nf=(n,m=2)=>n.toLocaleString('es-AR',{maximumFractionDigits:m});
  function prob(v){
    if(!Number.isFinite(v))return '—';
    if(v===0||v===1)return String(v);
    const [m,e]=v.toExponential(2).split('e');
    return nf(+m)+' × 10'+sup(+e);
  }
  function exponente(visibles){
    const v=visibles.filter(x=>Number.isFinite(x)&&x>0);
    return Math.max(-11,Math.min(-3,Math.floor(Math.log10(Math.min(1e-4,...v)))));
  }
  function segmento(g,x,y,u,v,c){
    g.strokeStyle=c;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  }
  function texto(g,s,x,y,cor,align='left',px=11){
    g.fillStyle=cor;g.font=px+'px system-ui';g.textAlign=align;g.fillText(s,x,y);
  }
  function flecha(g,x,y,c){
    g.fillStyle=c;g.beginPath();g.moveTo(x,y+5);g.lineTo(x-4,y-3);g.lineTo(x+4,y-3);g.closePath();g.fill();
  }
  function archivo(g,W,H,{metric,series,points,active,format=nf,caption=true}){
    // series = {nombre, color, filas}; cada fila conserva los denominadores del barrido S1.
    const titles={ber:'BER (probabilidad de error)',det:'Detección [%]',evm:'Eᵦ/N₀ por EVM [dB]',pot:'Eᵦ/N₀ por potencia [dB]'};
    const ber=metric==='ber',title=titles[metric];
    const P=r=>{
      if(ber){
        if(!r[4])return null;
        return r[3]?r[3]/r[4]:1/r[4];
      }
      return metric==='det'?100*r[1]/r[2]:r[metric==='evm'?5:6];
    };
    const values=series.flatMap(s=>s.filas.map(P)).filter(v=>v!==null);
    const e=exponente(values);
    const ymin=metric==='det'?0:Math.floor(Math.min(0,...values)/10)*10;
    const ymax=metric==='det'?100:Math.max(ymin+10,Math.ceil(Math.max(0,...values)/10)*10);
    const x=61,right=W-17,y=22,end=H-(caption?90:52),w=right-x,h=end-y;
    if(w<30||h<30)return;
    const xmin=points[0],xmax=points.at(-1);
    const X=v=>x+w*(v-xmin)/Math.max(1,xmax-xmin),Y=v=>ber?y+h*yLog(v):y+h*(ymax-v)/(ymax-ymin);
    const yLog=v=>Math.log10(Math.max(10**e,v))/e, dim='#a4afc3',grid='#293653';
    const ticks=ber?Array.from({length:1-e},(_,i)=>[10**(-i),decada(-i)]):
      Array.from({length:5},(_,i)=>{const v=ymin+(ymax-ymin)*i/4;return [v,format(v,1)]});
    ticks.forEach(([v,label])=>{segmento(g,x,Y(v),right,Y(v),grid);texto(g,label,x-6,Y(v)+3,dim,'right',10)});
    points.filter((_,i)=>i%Math.max(2,Math.ceil(points.length/7))===0||i===points.length-1).forEach(v=>{
      segmento(g,X(v),y,X(v),end,grid);texto(g,format(v,0),X(v),end+16,dim,'center',10);
    });
    g.save();g.translate(14,y+h/2);g.rotate(-Math.PI/2);
    texto(g,title,0,0,dim,'center');g.restore();
    texto(g,'Ajuste RF TX [dB]',(right+x)/2,end+36,dim,'center');
    g.save();g.setLineDash([4,4]);segmento(g,X(active),y,X(active),end,dim);g.restore();
    series.forEach(({color,filas})=>{
      g.strokeStyle=color;g.lineWidth=1.7;g.beginPath();
      let previous=false;
      filas.forEach(r=>{
        const v=P(r);
        if(v===null||(ber&&!r[3])){previous=false;return}
        if(previous)g.lineTo(X(r[0]),Y(v));else g.moveTo(X(r[0]),Y(v));previous=true;
      });
      g.stroke();g.lineWidth=1;
      filas.forEach(r=>{
        const v=P(r);
        if(v===null)return;
        if(ber&&!r[3]){flecha(g,X(r[0]),Y(v),color);return}
        g.fillStyle=color;g.beginPath();g.arc(X(r[0]),Y(v),r[0]===active?4.6:2.7,0,2*Math.PI);g.fill();
      });
    });
    if(caption){
      let offset=x,row=end+55;
      series.forEach(({nombre,color})=>{
        g.font='11px system-ui';const ww=g.measureText(nombre).width+29;
        if(offset+ww>right&&offset!==x){offset=x;row+=13}
        segmento(g,offset,row-4,offset+14,row-4,color);texto(g,nombre,offset+18,row,dim);
        offset+=ww;
      });
      texto(g,ber?'▼ 0 errores en N bits (marca en 1/N) · hueco: sin bits':'Línea vertical: TX seleccionado',x,H-10,dim,'left',10);
    }
  }
  return {prob,decada,exponente,archivo};
})();
