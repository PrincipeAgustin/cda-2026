// Decisión y métricas del retorno (QPSK): sigue a Sincronización con la misma captura del ejemplo.
// Ficha 1 · Decidir bits: Costas → signos de I y Q → bits.   Ficha 2 · Medir calidad: EVM, Eb/N0 por EVM y por potencia, BER.
// Fuentes: src/cda/sdr/costas.py, src/cda/recepcion/deteccion.py (demapear_qpsk), src/cda/sdr/receptor.py (TramaRecibida), src/cda/sdr/puesta_en_marcha.py (medir_ebn0),
// src/cda/sdr/enlace.py (ensayo_ber), barrido S1 por aire (sdr-datos.js).

sdrControles.ebn0Dec ??= 6;
const SDR_CUADROS_DECIDIR=[80,60,50], SDR_CUADROS_CALIDAD=[60,40,40,40];
const SDR_ACTIVIDAD=(32+64+512)/(32+64+512+64);   // STF + LTF + datos sobre la trama con su GAP (src/cda/sdr/parametros.py)
let sdrDatosCache=null;

// Gauss a partir de sdrDato (determinista, para que el ejemplo no cambie entre cuadros).
const decGauss=k=>{const u1=Math.max(1e-9,(sdrDato(k,21)+1)/2), u2=(sdrDato(k,22)+1)/2;return Math.sqrt(-2*Math.log(u1))*Math.cos(2*Math.PI*u2);};
const decGris=b=>[(1-2*b[1])*Math.SQRT1_2,(1-2*b[0])*Math.SQRT1_2];   // src/cda/modulacion/mapeo.py: el 1.er bit da el signo de Q, el 2.º el de I

function sdrResiduoSync(){
  // Repite la cuenta de Sincronización (CFO fino en cascada) para saber qué frecuencia queda sin corregir.
  const {rx,ra:rxf,estimado,plantilla,ltf,escala}=sdrCaptura();
  const correl=d=>{let a=0,b=0;plantilla.forEach((t,i)=>{a+=realComplejo(t,rx[d+i]);b+=imagComplejo(t,rx[d+i]);});return Math.hypot(a,b);};
  let inicio=SDR_LTF_INICIO-38,mejor=-1;
  for(let j=SDR_LTF_INICIO-38;j<SDR_LTF_INICIO+39;j++){const v=correl(j)+correl(j+256);if(v>mejor){mejor=v;inicio=j;}}
  const refs=Array.from({length:64},(_,k)=>ltf[k%32]);
  const uk=refs.map((q,k)=>{const p=rxf[inicio+k*8].map(v=>v/escala);return [realComplejo(q,p),imagComplejo(q,p)];});
  let fino=0;
  for(const [n,l] of [[0,8],[1,32]]){
    const acc=[0,0];for(let k=0;k+l<64;k++){acc[0]+=realComplejo(uk[k],uk[k+l]);acc[1]+=imagComplejo(uk[k],uk[k+l]);}
    let fl=sdrAngulo(acc)*SDR_FS/(2*Math.PI*l*8);
    if(n){const salto=SDR_FS/(l*8);fl+=salto*Math.round((fino-fl)/salto);}
    fino=fl;
  }
  return {residuo:sdrControles.cfo-estimado-fino};
}

function sdrDatosSincronizados(){
  // Los 512 símbolos de datos de una trama (1024 bits), con el residuo de frecuencia que deja la sincronización y ruido a la Eb/N0 elegida.
  const key=[sdrControles.cfo,sdrControles.ruido,sdrControles.ebn0Dec].join("/");
  if(sdrDatosCache?.key===key)return sdrDatosCache;
  const N=512, T=8/SDR_FS, ebn0=10**(sdrControles.ebn0Dec/10), sigma=Math.sqrt(1/(4*ebn0));   // Es = 1, Eb = Es/2 → N0/2 = 1/(4·Eb/N0)
  const {residuo}=sdrResiduoSync();
  const bits=Array.from({length:2*N},(_,k)=>sdrDato(k,31)<0?1:0);
  const enviados=Array.from({length:N},(_,k)=>decGris([bits[2*k],bits[2*k+1]]));
  const faseReal=Array.from({length:N},(_,k)=>2*Math.PI*residuo*(k+64-31.5)*T);   // giro acumulado desde el centro del LTF
  const recibidos=enviados.map((s,k)=>{const p=sdrRotar(s,faseReal[k]);return [p[0]+sigma*decGauss(2*k),p[1]+sigma*decGauss(2*k+1)];});
  // Lazo de Costas de src/cda/sdr/costas.py: e = sgn(I)·Q − sgn(Q)·I, filtro PI con Bn = 0,01 y ζ = 0,707.
  const bn=.01, zeta=.707, th=bn/(zeta+1/(4*zeta)), den=1+2*zeta*th+th*th, k1=4*zeta*th/den, k2=4*th*th/den;
  let fase=0, integ=0;
  const fases=[], salida=recibidos.map(s=>{
    const y=sdrRotar(s,-fase);fases.push(fase);
    const e=Math.sign(y[0])*y[1]-Math.sign(y[1])*y[0];integ+=k2*e;fase+=k1*e+integ;return y;
  });
  const decididos=salida.flatMap(y=>[y[1]<0?1:0,y[0]<0?1:0]);   // src/cda/recepcion/deteccion.py: 1.er bit = (Q < 0), 2.º = (I < 0)
  const errores=decididos.reduce((n,b,k)=>n+(b!==bits[k]),0);
  const ideal=y=>[Math.sign(y[0])*Math.SQRT1_2,Math.sign(y[1])*Math.SQRT1_2];
  const evm=Math.sqrt(salida.reduce((s,y)=>{const q=ideal(y);return s+(y[0]-q[0])**2+(y[1]-q[1])**2;},0)/N);
  return sdrDatosCache={key,N,bits,enviados,recibidos,salida,fases,faseReal,decididos,errores,evm,ideal,residuo,k1,k2};
}

const decIdeales=[[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b])=>[a*Math.SQRT1_2,b*Math.SQRT1_2]);
const decPuntos=(et,color,pts)=>({...series(et,color,pts),scatter:true});

function sdrDecidirBits(paso,f=0){
  const D=sdrDatosSincronizados(), u=f/(SDR_CUADROS_DECIDIR[paso]-1), grados=a=>a*180/Math.PI;
  const errFinal=grados(D.faseReal[D.N-1]-D.fases[D.N-1]);
  const etapas=[["d-fase","Seguir fase",`${num(Math.abs(errFinal),1)}° al final`,"lazo de Costas"],
    ["d-decidir","Decidir","signo de I y Q","2 bits por símbolo"],["d-bits","Comparar",`${D.errores} errores`,`de ${sdrMiles(2*D.N)} bits`]];
  const textos=[
    [`La sincronización dejó un residuo de ${sdrHz(D.residuo)}: durante los 512 símbolos de datos la fase sigue girando. El lazo de Costas la sigue símbolo a símbolo y la descuenta.`,
      "el LTF fijó la fase al comienzo de la trama, pero cualquier residuo de frecuencia la hace derivar a lo largo de los datos. Costas mide el error con los propios símbolos, sgn(I)·Q − sgn(Q)·I, sin conocer los bits, y corrige con un filtro proporcional e integral. Con Bn = 0,01 sigue derivas lentas sin seguir el ruido.",
      "<code>src/cda/sdr/costas.py</code>, <code>costas_qpsk</code> (Bn = 0,01, ζ = 0,707; ganancias de Rice, apéndice C); <code>costas_bn</code> en <code>src/cda/sdr/receptor.py</code>."],
    ["Cada símbolo se decide por los signos de sus componentes: el signo de Q da el primer bit y el de I el segundo.",
      "con el mapeo Gray de los labs, los vecinos de cada punto difieren en un solo bit: si el ruido empuja un símbolo al cuadrante de al lado, se equivoca un bit y no dos. La decisión solo mira signos, así que no depende de la amplitud.",
      "<code>src/cda/recepcion/deteccion.py</code>, <code>demapear_qpsk</code> (convención de bits del mapeo Gray); <code>src/cda/modulacion/mapeo.py</code>, <code>mapear_qpsk</code>."],
    [`Los bits decididos se comparan con los enviados: ${D.errores} errores en ${sdrMiles(2*D.N)} bits, BER = ${D.errores?yprob(D.errores/(2*D.N)):"0"}, con Eᵦ/N₀ = ${num(sdrControles.ebn0Dec,1)} dB.`,
      "solo se puede contar errores cuando se conocen los bits enviados. Por eso el banco transmite una trama de prueba con bits conocidos; con un archivo real, el receptor confía en el CRC de cada paquete.",
      "<code>src/cda/sdr/enlace.py</code>, <code>ensayo_ber</code> (bits de prueba con semilla 7); ejemplo: bits del ejemplo frente a los decididos."]
  ][paso];
  let visual;
  if(paso===0){
    const n=Math.max(2,Math.round(u*D.N));
    visual=graph("Símbolo de datos","Fase [°]",[series("Fase que dejó la sincronización",colors.ref,D.faseReal.map((v,k)=>[k,grados(v)]),true),
      series("Fase que sigue Costas",colors.sim,D.fases.slice(0,n).map((v,k)=>[k,grados(v)]))]);
    chart.active=n-1;
    visual+=graph("I","Q",[decPuntos("Antes de Costas",colors.hw,D.recibidos.slice(0,n).filter((_,k)=>k%2===0)),
      decPuntos("Después de Costas",colors.sim,D.salida.slice(0,n).filter((_,k)=>k%2===0)),decPuntos("Puntos QPSK",colors.ref,decIdeales)],{iq:true});
  }else if(paso===1){
    const n=Math.max(1,Math.round(u*D.N)), cuad=[[],[],[],[]];
    D.salida.slice(0,n).forEach(y=>cuad[(y[1]<0?2:0)+(y[0]<0?1:0)].push(y));
    visual=graph("I","Q",[decPuntos("00",colors.sim,cuad[0]),decPuntos("01",colors.hw,cuad[1]),decPuntos("10",colors.modelo,cuad[2]),decPuntos("11","#ff8fc7",cuad[3]),
      series("",colors.ref,[[-1.2,0],[1.2,0]],true),series("",colors.ref,[[0,-1.2],[0,1.2]],true)],{iq:true});
    const filas=D.salida.slice(0,Math.min(6,n)).map((y,k)=>[k,sdrComplejo(y),`Q ${y[1]<0?"−":"+"} · I ${y[0]<0?"−":"+"}`,`${y[1]<0?1:0}${y[0]<0?1:0}`]);
    visual+=tabla(["Símbolo","I + jQ","Signos","Bits"],filas);
  }else{
    // Renglones de 32 bits agrupados por byte, enviados arriba y decididos abajo, para que entren en el ancho del panel.
    const n=Math.max(8,Math.round(u*96)), errVistos=D.decididos.slice(0,n).reduce((c,b,k)=>c+(b!==D.bits[k]),0);
    const linea=(v,a,marcar)=>v.slice(a,Math.min(a+32,n)).map((b,j)=>{const k=a+j,t=marcar&&b!==D.bits[k]?`<mark>${b}</mark>`:b;return (j&&j%8===0?" ":"")+t;}).join("");
    let filas="";
    for(let a=0;a<n;a+=32)filas+=`<span>Enviados ${a}–${Math.min(a+32,n)-1}</span><code>${linea(D.bits,a,false)}</code><span>Decididos</span><code>${linea(D.decididos,a,true)}</code>`;
    visual=tarjeta(`<div class="sdr-bits">${filas}</div>`)+
      campos([["Bits comparados",`${n} de ${sdrMiles(2*D.N)}`],["Errores hasta acá",String(errVistos)],["Errores en la trama",String(D.errores)]]);
  }
  return sdrFilaPasos(etapas,paso,"repeat(3,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota("Continúa el ejemplo de Sincronización: los 512 símbolos de datos de una trama de 1024 bits, con el residuo de frecuencia que dejó el CFO fino y ruido a la Eᵦ/N₀ elegida.");
}

function sdrMedirCalidad(paso,f=0){
  const D=sdrDatosSincronizados(), u=f/(SDR_CUADROS_CALIDAD[paso]-1);
  const ebEVM=-20*Math.log10(D.evm)-10*Math.log10(2);
  const banco=BARRIDO_S1.qpsk.banco, en10=banco.find(r=>r[0]===-10);
  const ceros=banco.filter(r=>r[4]&&!r[3]);
  const etapas=[["c-evm","EVM",`${num(100*D.evm,1)} %`,"sin conocer bits"],["c-ebevm","Eᵦ/N₀ por EVM",`${num(ebEVM,1)} dB`,"desde la EVM"],
    ["c-ebpot","Eᵦ/N₀ por pot.",`${num(en10[6],1)} dB`,"banco, TX −10"],["c-ber","BER",`< ${yprob(3/en10[4])}`,"banco, TX −10"]];
  const textos=[
    [`Para cada símbolo se mide la distancia a su decisión. La EVM es el promedio cuadrático de esas distancias: ${num(100*D.evm,1)} % en el ejemplo.`,
      "no necesita conocer los bits: usa la decisión dura como referencia, así que el receptor la calcula en cualquier trama. A Eᵦ/N₀ baja subestima el error, porque un símbolo que cruzó de cuadrante se compara con el punto equivocado.",
      "<code>src/cda/sdr/receptor.py</code>, <code>TramaRecibida.evm</code>."],
    [`Si el error es todo ruido, Eₛ/N₀ ≈ 1/EVM² y Eᵦ/N₀ = Eₛ/N₀ − 3 dB: ${num(ebEVM,1)} dB en el ejemplo, para ${num(sdrControles.ebn0Dec,1)} dB reales. En el banco, con TX −10 dB, dio ${num(en10[5],1)} dB.`,
      "mide la calidad de los símbolos que llegan al detector, incluidas las imperfecciones del transmisor. Por eso en el banco se planta cerca de 18 dB aunque se suba la potencia: ahí manda el ruido propio del TX, no el del canal.",
      "<code>TramaRecibida.ebn0_db</code> y <code>snr_db</code>; banco: barrido S1 (<code>presentacion/sdr-datos.js</code>)."],
    [`Se mide la potencia recibida con el TX prendido y con el TX apagado: Eᵦ/N₀ = (P_on − P_off) / P_off · fs/Rb, con P_on corregida por la fracción activa de la trama (${num(100*SDR_ACTIVIDAD,1)} %). En el banco, con TX −10 dB, dio ${num(en10[6],1)} dB.`,
      `fs/Rb = 8,192 MHz / 2,048 Mbit/s = 4 pasa del ruido en toda la banda muestreada al ruido por bit. Esta estimación sube 1 dB por dB de ganancia; la de EVM se frena en unos 18 dB. La diferencia muestra que el límite no es el canal sino el transmisor.`,
      "<code>src/cda/sdr/puesta_en_marcha.py</code>, <code>medir_ebn0</code>; actividad: STF 32 + LTF 64 + datos 512 sobre 672 símbolos con el GAP (<code>src/cda/sdr/parametros.py</code>); banco: barrido S1."],
    [`El banco transmite 50 tramas de prueba por punto, 51 200 bits, y cuenta los errores. Desde TX −35 dB no hubo ninguno; con 0 errores en N bits se informa la cota: BER < 3/N = ${yprob(3/en10[4])} con 95 % de confianza.`,
      "una BER medida necesita errores para tener un valor. Sin errores solo se puede acotar: con 51 200 bits no se distingue 10⁻⁵ de 10⁻⁹. En el gráfico los puntos sin errores se dibujan en 1/N.",
      "<code>src/cda/sdr/enlace.py</code>, <code>ensayo_ber</code> (50 tramas); regla del 3 para 0 errores; banco: barrido S1."]
  ][paso];
  let visual;
  if(paso===0){
    const n=Math.max(1,Math.round(u*40)), pts=D.salida.slice(0,n);
    visual=graph("I","Q",[decPuntos("Símbolos",colors.sim,D.salida.slice(0,200)),decPuntos("Puntos QPSK",colors.ref,decIdeales),
      ...pts.map(y=>series("",colors.hw,[D.ideal(y),y])),series("Vector de error",colors.hw,[])],{iq:true});
  }else if(paso===1){
    visual=graph("EVM RMS [%]","Eᵦ/N₀ por EVM [dB]",[series("−20·log(EVM) − 3 dB",colors.ref,sample(4,60,57,x=>-20*Math.log10(x/100)-3.01)),
      decPuntos("Ejemplo",colors.sim,[[100*D.evm,ebEVM]]),decPuntos("Banco, TX −10 dB",colors.hw,[[100*10**(-(en10[5]+3.01)/20),en10[5]]])]);
  }else if(paso===2){
    const hasta=-55+u*55, filas=banco.filter(r=>r[0]<=hasta+.1&&r[1]);
    visual=graph("Ganancia TX [dB]","Eᵦ/N₀ [dB]",[series("Por potencia",colors.hw,filas.map(r=>[r[0],r[6]])),series("Por EVM",colors.sim,filas.map(r=>[r[0],r[5]])),
      series("","transparent",[[-55,-2],[0,45]])]);
    chart.active=Math.min(hasta,-10);
  }else{
    const hasta=-55+u*55, conErr=banco.filter(r=>r[0]<=hasta+.1&&r[3]), sin=ceros.filter(r=>r[0]<=hasta+.1);
    visual=graph("Ganancia TX [dB]","BER",[decPuntos("Con errores",colors.hw,conErr.map(r=>[r[0],r[3]/r[4]])),
      decPuntos("0 errores, en 1/N",colors.ref,sin.map(r=>[r[0],1/r[4]])),series("","transparent",[[-55,1e-5],[0,.1]])],{log:true});
  }
  return sdrFilaPasos(etapas,paso,"repeat(4,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos)+
    sdrNota(paso<2?"EVM y Eᵦ/N₀ por EVM del ejemplo: los 512 símbolos de datos después de Costas.":"Barrido S1 por aire: un Pluto+ en 1R1T, antenas a 15 cm, ganancia de RX 60 dB, 50 tramas por punto.");
}

// Registro: reemplaza las vistas viejas de las claves 16 (EVM) y 17 en el retorno. Manchester usa sdrVistasMan.
sdrBloquesActivos[16]=[["Decidir bits",3,sdrDecidirBits,SDR_CUADROS_DECIDIR]];
sdrBloquesActivos[17]=[["Medir calidad",4,sdrMedirCalidad,SDR_CUADROS_CALIDAD]];
