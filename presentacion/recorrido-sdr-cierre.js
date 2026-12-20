// FIN: conclusiones de simulación (Labs), emulación (SimPluto) y banco SDR (Pluto+) para los dos enlaces.
// Fuentes: notebooks de los Labs y ensayos del banco, presentacion/registros/sim_vs_real/tabla_sim_sim-medido.md,
// BARRIDO_S1 (sdr-datos.js), presentacion/registros/recuperado/*/resumen.json, presentacion/recuperacion/recuperacion-emulador.json.

const SDR_CAP_CIERRE=24; // capítulo 25: Comparación final
const SDR_CUADROS_CIERRE=[45,45,45,50,40];
// erfc de Numerical Recipes (erfcc, error relativo < 1,2×10⁻⁷).
function sdrErfc(x){const z=Math.abs(x),t=1/(1+z/2),r=t*Math.exp(-z*z-1.26551223+t*(1.00002368+t*(.37409196+t*(.09678418+t*(-.18628806+t*(.27886807+t*(-1.13520398+t*(1.48851587+t*(-.82215223+t*.17087277)))))))));return x>=0?r:2-r;}
const sdrQ=x=>sdrErfc(x/Math.SQRT2)/2;
// QPSK Gray: Q(√(2 Eb/N0)). Manchester con residual a 60°: 1/4 de la potencia a la portadora, Q(√(2·0,75·Eb/N0)).
const sdrTeoQPSK=db=>sdrQ(Math.sqrt(2*10**(db/10))), sdrTeoMan=db=>sdrQ(Math.sqrt(1.5*10**(db/10)));
const sdrCurva=(f,a=0,b=12)=>Array.from({length:49},(_,k)=>{const x=a+k*(b-a)/48;return [x,f(x)];}).filter(([,y])=>y>2e-7);
// Conteos [Eb/N0 dB, errores, bits] de la simulación del Lab 3.
const SDR_LAB3_QPSK=[[2,2505,65536],[4,785,65536],[6,334,131072],[8,214,1048576],[10,196,51707904]], SDR_LAB3_MAN=[[10,199,3720600]];
const SDR_SIMPLUTO_QPSK=[[2,1968,47104],[4,912,61440],[6,196,61440],[8,17,61440],[10,0,61440]], SDR_SIMPLUTO_MAN=[[10,3,61440]];
// Intervalo del 95 % para k errores: aproximación normal con k ≥ 20; Poisson exacto (Garwood) con pocos errores.
function sdrPoissonCDF(k,l){let s=0,term=Math.exp(-l);for(let i=0;i<=k;i++){if(i)term*=l/i;s+=term;}return s;}
function sdrIC95(k,n){
  if(k>=20){const d=1.96*Math.sqrt(k);return [(k-d)/n,(k+d)/n];}
  const bis=(f,a,b)=>{for(let i=0;i<80;i++){const m=(a+b)/2;f(m)?b=m:a=m;}return (a+b)/2;};
  const lo=k?bis(l=>1-sdrPoissonCDF(k-1,l)>=.025,0,k+50):0, hi=bis(l=>sdrPoissonCDF(k,l)<=.025,k,k+60);
  return [lo/n,hi/n];
}
const SDR_SUP="⁰¹²³⁴⁵⁶⁷⁸⁹", sdrExp=e=>"×10⁻"+String(-e).split("").map(c=>SDR_SUP[+c]).join("");
function sdrSci(v,d=2){const e=Math.floor(Math.log10(v));return num(v/10**e,d)+sdrExp(e);}
// Cantidad grande: con miles hasta un millón, después en notación científica con exponente positivo.
function sdrCantidad(v){if(v<1e6)return sdrMiles(Math.round(v));const e=Math.floor(Math.log10(v));return num(v/10**e,1)+"×10"+String(e).split("").map(c=>SDR_SUP[+c]).join("");}
const sdrBER=([,k,n])=>k?sdrSci(k/n):"0";
const sdrIC=([,k,n])=>{const [a,b]=sdrIC95(k,n),e=Math.floor(Math.log10(k?k/n:b));return `${k?num(a/10**e,2):"0"} a ${num(b/10**e,2)} ${sdrExp(e)}`;};
// Puntos con barra vertical del intervalo; un punto sin errores se sitúa en 1/N.
function sdrPuntosIC(nombre,color,pts){
  const s=[{...series(nombre,color,pts.map(([x,k,n])=>k?[x,k/n]:[x,1/n,true])),scatter:true}];
  pts.filter(([,k])=>k).forEach(p=>{const [a,b]=sdrIC95(p[1],p[2]);s.push(series("",color,[[p[0],Math.max(a,1e-7)],[p[0],b]]));});
  return s;
}
const sdrMarcoBER=()=>series("","transparent",[[0,1e-6],[12,.5]]);
const sdrRevelar=(p,u)=>p.slice(0,Math.max(1,Math.ceil(u*p.length)));
const SDR_FUENTE_04="notebook del Lab 3 y ensayos del banco";

function sdrCierre(paso,f){
  const u=f/(SDR_CUADROS_CIERRE[paso]-1);
  const etapas=[["k-sim","Simulación","Labs","AWGN"],["k-emu","Emulación","SimPluto","adquisición"],["k-banco","Banco","Pluto+","915 MHz"],["k-ber","BER","por EVM","cota 3/N"],["k-cmp","Cierre","2 enlaces","alcance"]];
  let visual, textos;
  if(paso===0){
    visual=graph("Eᵦ/N₀ [dB]","BER",[sdrMarcoBER(),series("QPSK · teoría",colors.ref,sdrCurva(sdrTeoQPSK),true),series("Manchester · teoría",colors.modelo,sdrCurva(sdrTeoMan),true),
        ...sdrPuntosIC("QPSK · Lab 3",colors.hw,sdrRevelar(SDR_LAB3_QPSK,u)),...sdrPuntosIC("Manchester · Lab 3",colors.sim,SDR_LAB3_MAN)],{log:true})+
      tabla(["Enlace","Punto","Teoría","Lab 3 · errores/bits","BER (IC 95 %)"],[
        ["QPSK","6 dB",sdrSci(sdrTeoQPSK(6)),"334/131 072",`${sdrBER(SDR_LAB3_QPSK[2])} (${sdrIC(SDR_LAB3_QPSK[2])})`],
        ["Manchester","10 dB",sdrSci(sdrTeoMan(10)),"199/3 720 600",`${sdrBER(SDR_LAB3_MAN[0])} (${sdrIC(SDR_LAB3_MAN[0])})`]])+
      tabla(["Enlace","Tasa bruta","Banda B99"],[["Retorno · QPSK","2 048 kbit/s","1,192 MHz"],["Ida · Manchester","32 kbit/s","77 kHz"]]);
    textos=["En los Labs el canal es AWGN y el receptor conoce el sincronismo. En los dos enlaces la teoría queda dentro del intervalo del 95 % de la BER simulada: la cadena de bits, pulsos y detección está bien armada. Que un valor quede apenas por debajo de la teoría es variación del conteo, no una simulación «mejor».",
      "Manchester necesita más Eᵦ/N₀ que QPSK para la misma BER porque un cuarto de la potencia se va en la portadora residual (60°). A cambio, la ida es 64 veces más lenta y ocupa 15 veces menos banda.",
      `${SDR_FUENTE_04}; tasas y B99 de los Labs 1 a 3 (Welch).`];
  }else if(paso===1){
    visual=graph("Eᵦ/N₀ [dB]","BER",[sdrMarcoBER(),series("QPSK · teoría",colors.ref,sdrCurva(sdrTeoQPSK),true),series("Manchester · teoría",colors.modelo,sdrCurva(sdrTeoMan),true),
        ...sdrPuntosIC("QPSK · SimPluto",colors.hw,sdrRevelar(SDR_SIMPLUTO_QPSK,u)),...sdrPuntosIC("Manchester · SimPluto",colors.sim,SDR_SIMPLUTO_MAN)],{log:true,zero:true})+
      tabla(["Enlace","Punto","Teoría","SimPluto · errores/bits","BER (IC 95 %)","Lectura"],[
        ["QPSK","6 dB",sdrSci(sdrTeoQPSK(6)),"196/61 440",`${sdrBER(SDR_SIMPLUTO_QPSK[2])} (${sdrIC(SDR_SIMPLUTO_QPSK[2])})`,"peor que la teoría"],
        ["Manchester","10 dB",sdrSci(sdrTeoMan(10)),"3/61 440",`${sdrBER(SDR_SIMPLUTO_MAN[0])} (${sdrIC(SDR_SIMPLUTO_MAN[0])})`,"compatible, no concluyente"]])+
      tabla(["Enlace","Ajuste a S1 (±2 dB por EVM)","Archivo por emulación"],[
        ["Retorno · QPSK","1/7 → 7/7 calibrado","40 014/40 014 paquetes · 0 errores · 106 CRC · 371,8 s"],
        ["Ida · Manchester","0/10 → 4/10 calibrado","1/1 paquete · 0 errores · 0,55 s"]]);
    textos=["En el emulador el receptor tiene que encontrar la trama y corregir frecuencia, fase y tiempo. En QPSK la BER queda por encima de la teórica y la teoría cae fuera de su intervalo del 95 %: es una pérdida real. En Manchester hay solo 3 errores en 61 440 bits: el intervalo va de 1,0×10⁻⁵ a 1,4×10⁻⁴, compatible con la teoría pero insuficiente para medir una pérdida. Con el canal calibrado, los archivos completos llegan sin errores.",
      "lo que agrega la emulación es la adquisición: el costo de sincronizar se ve en la BER del QPSK. Calibrar el canal con el banco acerca el modelo al montaje: QPSK pasa a 7 de 7 puntos dentro de ±2 dB; Manchester, a 4 de 10, porque su EVM en el banco sale peor de lo que el modelo predice.",
      `${SDR_FUENTE_04}; <code>presentacion/registros/sim_vs_real/tabla_sim_sim-medido.md</code>; <code>presentacion/registros/recuperado/comparacion_*/*/resumen.json</code>.`];
  }else if(paso===2){
    const S=BARRIDO_S1, det=r=>[r[0],100*r[1]/r[2]], umbral=m=>{const b=[...S[m].banco].sort((a,c)=>c[0]-a[0]);let x=b[0][0];for(const r of b){if(r[1]<r[2])break;x=r[0];}return x;};
    const q=S.qpsk.banco.map(det), m=S.man.banco.map(det), ev=(k)=>S[k].banco.find(r=>r[0]===-10)[5];
    visual=graph("Ganancia TX [dB]","Detección [%]",[series("Retorno · QPSK",colors.hw,sdrRevelar(q.sort((a,b)=>a[0]-b[0]),u)),series("Ida · Manchester",colors.sim,sdrRevelar(m.sort((a,b)=>a[0]-b[0]),u)),series("","transparent",[[-80,0],[-5,100]])])+
      tabla(["Enlace","50/50 desde","Eᵦ/N₀ por EVM a TX −10","BER antes del CRC","Rechazos CRC","Errores finales","Tasa útil"],[
        ["QPSK",`${String(umbral("qpsk")).replace("-","−")} dB`,`${num(ev("qpsk"),1)} dB`,"6,53×10⁻⁴","72","0 de 38 412 784","76,6 kbit/s"],
        ["Manchester",`${String(umbral("man")).replace("-","−")} dB`,`${num(ev("man"),1)} dB`,"0 de 4 096","0","0 de 1 800","1,48 kbit/s"]]);
    textos=["En el banco, con un Pluto+ a 915 MHz, los dos enlaces detectan todas las tramas por encima de su umbral y entregan el archivo completo sin errores: el audio de 150 s y el parche de texto.",
      "antes del CRC el QPSK todavía tiene errores (6,53×10⁻⁴ en el audio largo); el CRC descarta 72 copias y la repetición cíclica las reemplaza. La tasa útil queda muy por debajo de la bruta porque pesan las lecturas del búfer, las repeticiones y el procesamiento.",
      `barrido S1 en <code>sdr-datos.js</code>; ${SDR_FUENTE_04}; <code>presentacion/registros/recuperado/*_hw/resumen.json</code>.`];
  }else if(paso===3){
    // BER medida en el barrido S1 frente a la que predice la teoría con el Eb/N0 estimado por EVM y por potencia.
    const piso=1e-8, rev=p=>sdrRevelar(p,u);
    const graf=(m,nombre,teo,col)=>{
      const filas=[...BARRIDO_S1[m].banco].filter(r=>r[4]).sort((a,b)=>a[0]-b[0]);
      const pred=k=>filas.filter(r=>r[k]!=null).map(r=>[r[0],teo(r[k])]).filter(([,y])=>y>=piso);
      const med=filas.map(r=>r[3]?[r[0],r[3]/r[4]]:[r[0],3/r[4],true]);
      return graph("Ganancia TX [dB]",`BER · ${nombre}`,[series("","transparent",[[-70,piso],[-5,.5]]),
        {...series("Medida (▽ cota 3/N)",col,rev(med)),scatter:true},series("Predicha por EVM",colors.ref,rev(pred(5)),true),series("Predicha por potencia",colors.modelo,rev(pred(6)),true)],{log:true});
    };
    const fila=(m,tx,teo)=>{const r=BARRIDO_S1[m].banco.find(x=>x[0]===tx), pe=teo(r[5]), pp=r[6]==null?null:teo(r[6]);
      const s=v=>v==null?"—":v<1e-30?"< 10⁻³⁰":sdrSci(v,1);
      const db=v=>v==null?"":`${num(v,1)} dB → `;
      return [m==="qpsk"?"QPSK":"Manchester",`${String(tx).replace("-","−")} dB`,r[3]?`${sdrSci(r[3]/r[4],1)} (${r[3]})`:`0 (< ${sdrSci(3/r[4],1)})`,db(r[5])+s(pe),pp==null?"—":db(r[6])+s(pp),pe<1e-30?"imposible":sdrCantidad(3/pe)];};
    visual=graf("qpsk","QPSK",sdrTeoQPSK,colors.hw)+graf("man","Manchester",sdrTeoMan,colors.sim)+
      tabla(["Enlace","TX","Medida (errores)","Eᵦ/N₀ por EVM → BER","Eᵦ/N₀ por potencia → BER","Bits para afirmar la de EVM"],[
        fila("qpsk",-40,sdrTeoQPSK),fila("qpsk",-10,sdrTeoQPSK),fila("man",-60,sdrTeoMan),fila("man",-55,sdrTeoMan)])+
      sdrNota(`Con 0 errores en N bits solo se puede afirmar, al 95 %, BER < 3/N: para 10⁻⁶ hacen falta 3 millones de bits sin errores por condición. Cada punto del barrido S1 tiene 51 200 bits.`);
    textos=["Donde hay errores para contar, la BER que predice la EVM coincide con la medida: en QPSK a −40 dB se contaron 3,5×10⁻⁴; la EVM da Eᵦ/N₀ = 7,5 dB y predice 3,9×10⁻⁴. La potencia da 9,5 dB y predice 1,3×10⁻⁵, unas 26 veces menos. En el punto de trabajo (TX −10 dB) la EVM da 17,5 dB, que corresponde a una BER del orden de 10⁻²⁶: ningún ensayo podría ver esos errores.",
      "por eso la BER del punto de trabajo no se cuenta: se cuenta en el borde, se comprueba ahí que la EVM la predice, y en el punto de trabajo se estima desde la EVM. La EVM mide lo que llega al decisor; la potencia, energía que el receptor no aprovecha entera. Dos límites: en Manchester la EVM es pesimista (a −55 dB da 8,4 dB, predice 6,5×10⁻⁴ y se contaron 0 errores), y no predice los fallos de trama enteros que filtra el CRC.",
      `barrido S1 en <code>sdr-datos.js</code> (Eᵦ/N₀ por EVM y por potencia); teoría Q(√(2·Eᵦ/N₀)) en QPSK y Q(√(1,5·Eᵦ/N₀)) en Manchester; ${SDR_FUENTE_04} §8.`];
  }else{
    visual=tabla(["Etapa","Qué valida","Retorno · QPSK","Ida · Manchester"],[
      ["Simulación","Modulación y detección con sincronismo conocido","Teoría dentro del IC 95 % (6 dB)","Teoría dentro del IC 95 % (10 dB)"],
      ["Emulación","Adquisición y canal calibrado","BER mayor que la teoría; 7/7 en S1; audio entero","3 errores: compatible, no concluyente; 4/10 en S1; texto entero"],
      ["Banco SDR","Montaje real y protocolo de entrega","Audio 150 s: 0 errores, 76,6 kbit/s","Parche 225 B: 0 errores, 1,48 kbit/s"]])+
      sdrNota("Alcance: una placa 1R1T con TX y RX compartiendo el oscilador, antenas a 15 cm y RX manual a 60 dB. Cero errores finales no prueban una BER de 10⁻⁶: harían falta unos tres millones de bits por condición, antes del CRC.");
    textos=["Las tres etapas se encadenan: la simulación fija la referencia teórica, la emulación agrega la adquisición y un canal calibrado con el banco, y el banco confirma que los dos archivos llegan íntegros.",
      "cada etapa contesta una pregunta distinta. La BER mide la modulación; la detección y la EVM miden al receptor; la entrega sin errores mide el protocolo completo (whitening, CRC y repetición cíclica). Los dos enlaces cumplieron las tres.",
      `${SDR_FUENTE_04} §2, §6 y §8.`];
  }
  return sdrFilaPasos(etapas,paso,"repeat(5,minmax(0,1fr))")+visual+sdrPasoPaquete(...textos);
}
sdrBloquesActivos[SDR_CAP_CIERRE]=[["Conclusiones",5,sdrCierre,SDR_CUADROS_CIERRE]];
if(typeof sdrVistasMan!=="undefined")sdrVistasMan[SDR_CAP_CIERRE]=[["Conclusiones",5,sdrCierre,SDR_CUADROS_CIERRE]];
