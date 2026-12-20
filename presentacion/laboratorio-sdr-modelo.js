/* Banco pedagógico. Señales IQ y receptor simplificado en JavaScript. */
'use strict';
const BancoSDR=(()=>{
  const C=299792458,TAU=2*Math.PI,bit=v=>v?1:0;
  const db=v=>10*Math.log10(Math.max(v,1e-30)),lin=v=>10**(v/10),amp=v=>10**(v/20);
  const limit=(v,a,b)=>Math.max(a,Math.min(b,v));
  const mean=(x,y,start=0,end=x.length)=>{
    let s=0;for(let i=start;i<end;i++)s+=x[i]**2+y[i]**2;return s/(end-start);
  };
  function random(seed){
    let state=seed>>>0;
    return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return (state+.5)/4294967296};
  }
  function normal(rand){
    const f=Math.sqrt(-2*Math.log(rand())),a=TAU*rand();return [f*Math.cos(a),f*Math.sin(a)];
  }
  function hexBits(hex){return [...hex].flatMap(c=>[3,2,1,0].map(j=>parseInt(c,16)>>j&1))}
  function rmsPulse(alpha,span,L){
    const d=span*L/2;
    const p=Float64Array.from({length:2*d+1},(_,i)=>{
      const t=(i-d)/L;
      if(!t)return 1-alpha+4*alpha/Math.PI;
      if(Math.abs(Math.abs(t)-1/(4*alpha))<1e-9)return alpha/Math.SQRT2*((1+2/Math.PI)*Math.sin(Math.PI/(4*alpha))+(1-2/Math.PI)*Math.cos(Math.PI/(4*alpha)));
      return (Math.sin(Math.PI*t*(1-alpha))+4*alpha*t*Math.cos(Math.PI*t*(1+alpha)))/(Math.PI*t*(1-(4*alpha*t)**2));
    });
    const e=Math.sqrt(p.reduce((s,v)=>s+v*v,0));
    return p.map(v=>v/e);
  }
  function geometria(p){
    const q=p.modo==='qpsk',Rb=p.rb*1000,Rs=q?Rb/2:2*Rb,L=q?p.sps:p.L,fs=Rs*L;
    const stf=q?p.periodo*p.stf:0,ltf=q?2*p.ltf:0;
    const pre=q?(stf+ltf)*L:(32*p.idle+24)*2*L;
    const payload=p.bits*(q?L/2:2*L),guard=q?p.gap*L:0;
    const N=pre+payload+guard,delay=q?p.periodo*L:0;
    return {q,Rb,Rs,L,fs,stf,ltf,pre,payload,guard,N,delay,
      ancho:Rs*(1+p.alpha),tiempo:N/fs,eficiencia:(p.bits-64)/(N*Rb/fs),
      necesita:N-guard,lambda:C/(1e6*p.fc)};
  }
  const uintBits=v=>Array.from({length:16},(_,k)=>v>>(15-k)&1);
  const fromBits=b=>b.reduce((s,v)=>s*2+v,0);
  function crc16(bits){
    let crc=65535;
    for(const b of bits){const fb=(crc>>15&1)^b;crc=(crc<<1)&65535;if(fb)crc^=0x1021}
    return crc;
  }
  const pn=Uint8Array.from({length:255},()=>1);
  for(let i=8;i<pn.length;i++)pn[i]=pn[i-8]^pn[i-7]^pn[i-6]^pn[i-5]^pn[i-4]^pn[i-2];
  function whitening(bits,p){
    return p.whitening===false?bits:bits.map((v,i)=>v^pn[i%pn.length]);
  }
  function formarBits(p){
    const n=p.bits-64,rand=random(7009);
    const datos=Array.from({length:n},(_,i)=>p.patron==='ceros'?0:p.patron==='alternados'?i%2:bit(rand()>.5));
    const cuerpo=uintBits(0).concat(uintBits(1),uintBits(n),datos);
    return whitening(Uint8Array.from(cuerpo.concat(uintBits(crc16(cuerpo)))),p);
  }
  function validaBloque(bits,p){
    const b=whitening(bits,p),crc=fromBits(b.subarray(b.length-16));
    return crc16(b.subarray(0,b.length-16))===crc&&fromBits(b.subarray(0,16))<fromBits(b.subarray(16,32))&&fromBits(b.subarray(32,48))<=b.length-64;
  }
  function trama(p,g){
    const r1=random(1234);
    const bits=formarBits(p);
    const [a,b]=[new Float64Array(g.N),new Float64Array(g.N)];
    const pulse=rmsPulse(p.alpha,p.span,g.L),mid=(pulse.length-1)/2,preRe=[],preIm=[];
    function symbol(i,re,im){
      if(i*g.L<g.pre){preRe.push(re);preIm.push(im)}
      for(let k=0;k<pulse.length;k++){const n=(i*g.L+k-mid+g.N)%g.N;a[n]+=re*pulse[k];b[n]+=im*pulse[k]}
    }
    const training=()=>phase(2*bit(r1()>.5)+bit(r1()>.5));
    function phase(i){return [(i&1)?-Math.SQRT1_2:Math.SQRT1_2,i&2?-Math.SQRT1_2:Math.SQRT1_2]}
    function carrier(){return p.beta*Math.PI/180}
    function build(q){
      if(q){
        const short=Array.from({length:p.periodo},training),long=Array.from({length:p.ltf},training);
        for(let i=0;i<g.stf;i++)symbol(i,...short[i%p.periodo]);
        for(let i=0;i<g.ltf;i++)symbol(i+g.stf,...long[i%p.ltf]);
        for(let i=0;i<p.bits/2;i++)symbol(g.stf+g.ltf+i,...phase(2*bits[2*i]+bits[2*i+1]));
      }else{
        const pre=Array.from({length:p.idle},()=>hexBits('352EF853')).flat().concat(hexBits('FAF320'));
        const beta=carrier(),norm=g.L/pulse.reduce((s,v)=>s+v,0);
        const code=pre.concat(Array.from(bits));
        for(let i=0;i<code.length;i++){const v=(2*code[i]-1)*Math.sin(beta)*norm;symbol(2*i,0,v);symbol(2*i+1,0,-v)}
        a.fill(Math.cos(beta));
      }
      let max=0;for(let i=0;i<a.length;i++)max=Math.max(max,Math.abs(a[i]),Math.abs(b[i]));
      for(let i=0;i<a.length;i++){a[i]/=max;b[i]/=max}
      return {a,b,pulse,bits,preRe,preIm,activa:mean(a,b,0,g.N-g.guard),media:mean(a,b)};
    }
    return build(g.q);
  }
  function presupuesto(p,g,t){
    const fspl=20*Math.log10(4*Math.PI*p.distancia/g.lambda);
    const L=p.canal==='libre'?fspl-p.antTx-p.antRx+p.adicional:p.perdida;
    const picos=p.pfs+p.tx+p.backoff,pRxPico=picos-L;
    const ptx=picos+db(t.activa),ptxMedia=picos+db(t.media),prx=ptx-L;
    const fsrx=p.pfsRx-p.rx;
    const qsnr=db(2048**2/(2/12));
    const nt=-173.975+10*Math.log10(p.kelvin/290)+p.nf+db(g.fs);
    const nq=fsrx-qsnr, n=db(lin(nt)+lin(nq)),n0=n-db(g.fs);
    const eb=prx-n0-db(g.Rb),ebTermico=prx-(nt-db(g.fs))-db(g.Rb);
    const ebData=eb+(g.q?0:db(Math.sin(p.beta*Math.PI/180)**2));
    return {fspl,L,picos,ptx,ptxMedia,prx,fsrx,nq,nt,n,n0,eb,ebTermico,ebData,
      adc:pRxPico-fsrx,cfo:p.clock==='ppm'?1e6*p.fc*(p.ppmTx-p.ppmRx)/1e6+p.offset:p.offset,
      sro:p.clock==='ppm'?((1+p.ppmTx*1e-6)/(1+p.ppmRx*1e-6)-1):0};
  }
  function captura(p,g,t,b,seed){
    const n=p.buffer,rand=random(seed),a=new Float64Array(n),i=new Float64Array(n);
    const lead=Math.round(Math.min(384,g.N/12,g.q?384:24*g.L)*(.6+.4*rand()));
    const power=amp(b.picos-b.L-b.fsrx),sigma=Math.sqrt(lin(b.nt-b.fsrx)/2);
    const dphi=TAU*b.cfo/g.fs,fi=p.fase*Math.PI/180;
    let clipped=0;
    for(let k=0;k<n;k++){
      const j=((k-lead)*(1+b.sro)+g.N)%g.N,j0=Math.floor(j),j1=(j0+1)%g.N,f=j-j0;
      const re=p.txOn?power*(t.a[j0]+f*(t.a[j1]-t.a[j0])):0,im=p.txOn?power*(t.b[j0]+f*(t.b[j1]-t.b[j0])):0;
      const c=Math.cos(fi+k*dphi),s=Math.sin(fi+k*dphi),[u,v]=normal(rand);
      const x=re*c-im*s+sigma*u,y=re*s+im*c+sigma*v;
      if(Math.abs(x)>=1||Math.abs(y)>=1)clipped++;
      a[k]=limit(Math.round(2048*x),-2048,2047)/2048;
      i[k]=limit(Math.round(2048*y),-2048,2047)/2048;
    }
    return {a,b:i,lead,clipped:clipped/n};
  }
  function fft(re,im){
    for(let i=1,j=0;i<re.length;i++){
      let k=re.length>>1;while(j&k){j^=k;k>>=1}j^=k;
      if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}
    }
    for(let size=2;size<=re.length;size*=2){
      const h=size/2,cs=Math.cos(-TAU/size),sn=Math.sin(-TAU/size);
      for(let b=0;b<re.length;b+=size){
        let c=1,s=0;
        for(let j=b;j<b+h;j++){
          const u=re[j+h]*c-im[j+h]*s,v=re[j+h]*s+im[j+h]*c;
          re[j+h]=re[j]-u;im[j+h]=im[j]-v;re[j]+=u;im[j]+=v;
          const x=c*cs-s*sn;s=c*sn+s*cs;c=x;
        }
      }
    }
  }
  function psd(a,b,fs,N=8192){
    const m=Math.min(N,a.length),segments=Math.max(1,Math.min(8,Math.floor(a.length/m*2-1)));
    const win=Float64Array.from({length:m},(_,i)=>.5-.5*Math.cos(TAU*i/m)),gain=fs*win.reduce((s,v)=>s+v*v,0)*segments;
    const out=new Float64Array(N);
    for(let j=0;j<segments;j++){
      const start=segments===1?0:Math.floor((a.length-m)*j/(segments-1));
      const re=new Float64Array(N),im=new Float64Array(N);
      for(let i=0;i<m;i++){re[i]=a[start+i]*win[i];im[i]=b[start+i]*win[i]}
      fft(re,im);
      for(let i=0;i<N;i++){const k=(i+N/2)%N;out[i]+=(re[k]**2+im[k]**2)/gain}
    }
    return out;
  }
  function b99(dens,fs){
    const n=dens.length/2,target=.99*dens.reduce((s,v)=>s+v,0);
    let sum=dens[n];for(let i=1;i<n;i++){sum+=dens[n+i]+dens[n-i];if(sum>=target)return 2*i*fs/dens.length}
    return fs;
  }
  function giro(r,f,fs,n=r.a.length){
    const a=new Float64Array(n),b=new Float64Array(n),d=-TAU*f/fs;
    for(let i=0;i<n;i++){const c=Math.cos(i*d),s=Math.sin(i*d);a[i]=r.a[i]*c-r.b[i]*s;b[i]=r.a[i]*s+r.b[i]*c}
    return {a,b};
  }
  function acoplado(a,pulse,k){
    let v=0;const start=k-(pulse.length-1)/2;
    for(let j=Math.max(0,-start);j<Math.min(pulse.length,a.length-start);j++)v+=a[start+j]*pulse[j];
    return v;
  }
  function fallo(motivo,metrics=[],marks={}){return {motivo,metrics,marks,bits:0,errores:null,evm:null,crc:null,constelacion:[]}}
  function qpskRx(p,g,t,rx){
    const W=p.ventana,D=g.delay;
    if(W>=g.stf*g.L-D)return fallo('La ventana y el retardo no caben dentro del STF.');
    const n=Math.min(rx.a.length-W-D, Math.round(g.N)+rx.lead),R=rx.a,I=rx.b;
    if(n<=0)return fallo('El buffer es menor que la ventana de adquisición.');
    const metrics=new Float64Array(n);
    let x=0,y=0,e0=0,e1=0;
    function sum(i,k){
      const a=R[i],b=I[i],c=R[i+D],d=I[i+D];
      x+=k*(a*c+b*d);y+=k*(a*d-b*c);e0+=k*(a*a+b*b);e1+=k*(c*c+d*d);
    }
    for(let i=0;i<W;i++)sum(i,1);
    let run=0,best=null,sx=0,sy=0;
    for(let i=0;i<n;i++){
      const m=(x*x+y*y)/Math.max(1e-24,e0*e1);metrics[i]=m;
      if(m>=p.umbral){if(run===0){sx=sy=0}sx+=x;sy+=y;run++}else run=0;
      if(run===p.minRun&&best===null)best={inicio:i-run+1,cfo:Math.atan2(sy,sx)*g.fs/(TAU*D)};
      if(i+1<n){sum(i,-1);sum(i+W,1)}
    }
    if(best===null)return fallo('La métrica STF no sostiene el umbral el tiempo requerido.',metrics);
    const r=giro(rx,p.corregir?best.cfo:0,g.fs);
    const lo=Math.max(0,best.inicio-g.L*p.span),hi=Math.min(r.a.length,best.inicio+g.stf*g.L+W+D+g.L*(p.span+4));
    const end=Math.min(r.a.length,hi+g.ltf*g.L+1),ma=new Float64Array(end),mb=new Float64Array(end);
    for(let n=lo;n<end;n++){ma[n]=acoplado(r.a,t.pulse,n);mb[n]=acoplado(r.b,t.pulse,n)}
    let peak=0,start=-1, fine=0,hRe=1,hIm=0;
    for(let j=lo;j<hi&&j+(g.ltf-1)*g.L<end;j++){
      let u=0,v=0,w=0,z=0,E=0;
      for(let k=0;k<p.ltf;k++){
        const i=j+k*g.L,j2=i+p.ltf*g.L,ar=t.preRe[g.stf+k],ai=t.preIm[g.stf+k];
        u+=ma[i]*ar+mb[i]*ai;v+=mb[i]*ar-ma[i]*ai;
        w+=ma[j2]*ar+mb[j2]*ai;z+=mb[j2]*ar-ma[j2]*ai;
        E+=ma[i]**2+mb[i]**2+ma[j2]**2+mb[j2]**2;
      }
      const score=(u*u+v*v+w*w+z*z)/Math.max(1e-24,E*p.ltf);
      if(score>peak){
        peak=score;start=j;
        fine=Math.atan2(u*z-v*w,u*w+v*z)*g.fs/(TAU*p.ltf*g.L);
      }
    }
    if(start<0||peak<.1)return fallo('Hay candidato STF, pero el patrón LTF queda débil.',metrics,best);
    const marks={...best,ltf:start,fine,peak};
    const first=start+g.ltf*g.L;
    if(first+(p.bits/2-1)*g.L+(t.pulse.length-1)/2+Math.abs(p.delta)>=rx.a.length)return fallo('El buffer termina antes de la última decisión.',metrics,marks);
    if(p.corregir){
      hRe=hIm=0;
      for(let k=0;k<g.ltf;k++){
        const j=start+k*g.L,ph=-TAU*fine*(j-start)/g.fs,c=Math.cos(ph),s=Math.sin(ph);
        const a=ma[j]*c-mb[j]*s,b=ma[j]*s+mb[j]*c,qr=t.preRe[g.stf+k],qi=t.preIm[g.stf+k];
        hRe+=a*qr+b*qi;hIm+=b*qr-a*qi;
      }
      hRe/=g.ltf;hIm/=g.ltf;
    }else{
      hRe=Math.sqrt(mean(r.a,r.b))*Math.sqrt(g.L);hIm=0;
    }
    const norm=Math.max(1e-20,hRe*hRe+hIm*hIm),constelacion=[],dec=new Uint8Array(p.bits);
    let errores=0,es=0;
    for(let k=0;k<p.bits/2;k++){
      const j=first+k*g.L+p.delta,ar=acoplado(r.a,t.pulse,j),ai=acoplado(r.b,t.pulse,j);
      const ph=p.corregir?-TAU*fine*(j-start)/g.fs:0,c=Math.cos(ph),s=Math.sin(ph);
      const v=ar*c-ai*s,w=ar*s+ai*c,re=(v*hRe+w*hIm)/norm,im=(w*hRe-v*hIm)/norm;
      dec[2*k]=bit(im<0);dec[2*k+1]=bit(re<0);
      errores+=(dec[2*k]!==t.bits[k*2])+(dec[2*k+1]!==t.bits[k*2+1]);
      es+=(re-(1-2*t.bits[2*k+1])*Math.SQRT1_2)**2+(im-(1-2*t.bits[2*k])*Math.SQRT1_2)**2;
      if(k<700)constelacion.push([re,im]);
    }
    return {bits:p.bits,errores,evm:Math.sqrt(es/(p.bits/2)),crc:validaBloque(dec,p),metrics,marks,constelacion};
  }
  function forwardRx(p,g,t,rx){
    const N=16384,power=psd(rx.a.subarray(0,32768),rx.b.subarray(0,32768),g.fs,N);
    const fstep=g.fs/N,m=Math.min(N/2-2,Math.floor(p.busqueda*1000/fstep));
    let peak=N/2;
    for(let k=N/2-m;k<=N/2+m;k++)if(power[k]>power[peak])peak=k;
    const yl=Math.log(power[peak-1]+1e-30),ym=Math.log(power[peak]+1e-30),yr=Math.log(power[peak+1]+1e-30);
    const cfo=(peak-N/2+limit(.5*(yl-yr)/(yl-2*ym+yr||1),-.5,.5))*fstep;
    const r=giro(rx,p.corregir?cfo:0,g.fs);
    const half=p.media*2*g.L/2,mr=new Float64Array(r.a.length+1),mi=new Float64Array(mr.length),q=new Float64Array(r.a.length);
    for(let k=0;k<r.a.length;k++){mr[k+1]=mr[k]+r.a[k];mi[k+1]=mi[k]+r.b[k]}
    for(let k=0;k<q.length;k++){
      const lo=Math.max(0,k-half),hi=Math.min(q.length,k+half),x=mr[hi]-mr[lo],y=mi[hi]-mi[lo],a=Math.max(1e-12,Math.hypot(x,y));
      q[k]=p.corregir?(r.b[k]*x-r.a[k]*y)/a:r.b[k];
    }
    const L=g.L,n=g.pre/(2*L),lim=Math.min(Math.round(g.L*38),q.length-g.pre),filt=new Float64Array(Math.max(0,lim+g.pre));
    if(lim<=0)return fallo('El buffer no alcanza para correlacionar el preámbulo.',[],{cfo});
    for(let i=0;i<filt.length;i++)filt[i]=acoplado(q,t.pulse,i);
    const metric=new Float64Array(lim),prefix=t.preIm.filter((_,i)=>i%2===0);
    let inicio=0,score=0;
    for(let j=0;j<lim;j++){
      let c=0,E=0;
      for(let k=0;k<n;k++){
        const i=j+2*k*L,y=filt[i]-filt[i+L];c+=y*Math.sign(prefix[k]);E+=y*y;
      }
      const m=c/Math.sqrt(Math.max(1e-24,E*n));metric[j]=m;
      if(m>score){score=m;inicio=j}
    }
    const marks={inicio,cfo,peak:score};
    if(score<p.umbral)return fallo('La plantilla idle + ASM quedó por debajo del umbral.',metric,marks);
    if(inicio+g.pre+g.payload-L+(t.pulse.length-1)/2+Math.abs(p.delta)>=q.length)return fallo('El buffer termina antes de la última decisión.',metric,marks);
    let fuerza=0;
    for(let k=0;k<n;k++){const j=inicio+2*k*L;fuerza+=(filt[j]-filt[j+L])*Math.sign(prefix[k])}
    fuerza=Math.max(1e-12,fuerza/n);
    let errores=0,E=0;const constelacion=[],dec=new Uint8Array(p.bits);
    for(let k=0;k<p.bits;k++){
      const i=inicio+g.pre+2*k*L+p.delta;
      const v=(acoplado(q,t.pulse,i)-acoplado(q,t.pulse,i+L))/fuerza;
      dec[k]=bit(v>0);errores+=dec[k]!==t.bits[k];E+=(v-(2*t.bits[k]-1))**2;
      if(k<700)constelacion.push([0,v]);
    }
    return {bits:p.bits,errores,evm:Math.sqrt(E/p.bits),crc:validaBloque(dec,p),metrics:metric,marks,constelacion};
  }
  function preparar(p){
    const g=geometria(p),t=trama(p,g),b=presupuesto(p,g,t);
    return {g,t,b};
  }
  function probar(p,modelo,seed){
    const {g,t,b}=modelo,rx=captura(p,g,t,b,seed);
    const r=p.txOn?(g.q?qpskRx(p,g,t,rx):forwardRx(p,g,t,rx)):fallo('TX apagado: el buffer contiene ruido.');
    return {r,rx};
  }
  function ensayo(p,seed){
    const modelo=preparar(p),{g,t,b}=modelo,{r,rx}=probar(p,modelo,seed);
    const tx=psd(t.a,t.b,g.fs),adc=psd(rx.a,rx.b,g.fs);
    // En Manchester, la PSD de datos excluye la portadora sumada en I.
    const psdDatos=g.q?tx:psd(new Float64Array(t.a.length),t.b,g.fs);
    return {g,t,b,rx,r,tx,adc,b99:b99(psdDatos,g.fs)};
  }
  function integrado(psd,fs,rbw,offset){
    const df=fs/psd.length,m=psd.length/2+offset/df;
    if(m<0||m>=psd.length)return null;
    const bins=rbw/df;
    if(bins<=1){const i=Math.floor(m),s=m-i;return (psd[i]*(1-s)+(psd[i+1]??psd[i])*s)*rbw}
    const lo=m-bins/2,hi=m+bins/2;
    let sum=0;
    for(let k=Math.max(0,Math.floor(lo));k<=Math.min(psd.length-1,Math.ceil(hi));k++){
      const w=Math.max(0,Math.min(k+.5,hi)-Math.max(k-.5,lo));sum+=psd[k]*w*df;
    }
    return sum;
  }
  function medirOnOff(p,modelo,seed){
    const {g,t,b}=modelo;
    const on=captura({...p,txOn:true},g,t,b,seed),off=captura({...p,txOn:false},g,t,b,seed+1);
    const pon=mean(on.a,on.b),poff=mean(off.a,off.b),exceso=pon-poff;
    const pa=exceso>0?exceso*t.activa/t.media:null;
    return {encendido:db(pon)+b.fsrx,apagado:db(poff)+b.fsrx,pactiva:pa===null?null:db(pa)+b.fsrx,
      eb:pa!==null&&poff>0?db(pa/poff)+db(g.fs/g.Rb):null,clipped:on.clipped};
  }
  return {geometria,trama,presupuesto,ensayo,preparar,probar,integrado,medirOnOff,db,lin};
})();
