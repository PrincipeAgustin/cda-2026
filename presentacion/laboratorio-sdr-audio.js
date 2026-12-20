'use strict';
(()=>{
const $=id=>document.getElementById(id),nf=n=>new Intl.NumberFormat('es-AR').format(n);
const AIRE={paquetes_recibidos:2667,paquetes_total:2667,crc_fallidos:2,errores:0,bits_enviados:2560000};
const EMU={segundos:10,paquetes_recibidos:2667,paquetes_totales:2667,crc_rechazados:7,errores_finales:0,bits:2560000};
$('audioMetAire').textContent=`Duración 10 s · ${nf(AIRE.paquetes_recibidos)}/${nf(AIRE.paquetes_total)} paquetes · ${nf(AIRE.crc_fallidos)} con CRC (verificación de redundancia cíclica) fallido · ${nf(AIRE.errores)} bits distintos en ${nf(AIRE.bits_enviados)} bits`;
$('audioMetEmu').textContent=`Duración ${EMU.segundos} s · ${nf(EMU.paquetes_recibidos)}/${nf(EMU.paquetes_totales)} paquetes · ${nf(EMU.crc_rechazados)} rechazados por CRC · ${nf(EMU.errores_finales)} bits distintos en ${nf(EMU.bits)} bits`;
document.querySelectorAll('.audioCard audio[data-audio]').forEach(el=>{
  if(el.dataset.audio==="emuComparable"){el.src="recuperacion/audio-s2-emulador-10s.wav";return}
  const bin=atob(SDR_AUDIOS[el.dataset.audio]),bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));
  el.src=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
});
let ctx,ganancia;
const gan=$('audioGan'),val=$('audioGanVal');
gan.addEventListener('input',()=>{val.textContent='x'+gan.value;if(ganancia)ganancia.gain.value=+gan.value});
const audios=document.querySelectorAll('.audioCard audio');
audios.forEach(a=>a.addEventListener('play',()=>{
  if(!ctx){
    ctx=new AudioContext();ganancia=ctx.createGain();ganancia.gain.value=+gan.value;ganancia.connect(ctx.destination);
    audios.forEach(el=>ctx.createMediaElementSource(el).connect(ganancia));
  }
  if(ctx.state==='suspended')ctx.resume();
}));
})();
