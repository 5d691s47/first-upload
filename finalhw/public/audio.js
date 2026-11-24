export function wavBlob(samples, rate=16000) {
  const b=new ArrayBuffer(44+samples.length*2),v=new DataView(b);
  const str=(offset,s)=>{for(let i=0;i<s.length;i++)v.setUint8(offset+i,s.charCodeAt(i));};
  str(0,'RIFF');v.setUint32(4,b.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.max(-1,Math.min(1,samples[i]))*(samples[i]<0?32768:32767),true);
  return new Blob([b],{type:'audio/wav'});
}
export async function decode(blob) {
  const context=new AudioContext();
  try{return await context.decodeAudioData(await blob.arrayBuffer());} finally {await context.close();}
}
export function cutAudio(buffer,ranges) {
  const rate=16000,gap=Math.floor(rate*.22),parts=[];let total=0;
  for(const r of ranges) {
    const length=Math.max(0,Math.floor((Math.min(r.end,buffer.duration)-Math.max(0,r.start))*rate));
    if(!length)continue;
    const samples=new Float32Array(length);
    for(let i=0;i<length;i++) {
      const pos=(Math.max(0,r.start)+i/rate)*buffer.sampleRate,lo=Math.floor(pos),hi=Math.min(lo+1,buffer.length-1),mix=pos-lo;
      let value=0;
      for(let ch=0;ch<buffer.numberOfChannels;ch++) {const data=buffer.getChannelData(ch);value+=((data[lo]??0)*(1-mix)+(data[hi]??0)*mix)/buffer.numberOfChannels;}
      const fade=Math.min(1,i/160,(length-1-i)/160);
      samples[i]=value*Math.max(0,fade);
    }
    parts.push(samples);total+=length+gap;
  }
  const output=new Float32Array(Math.max(0,total-(parts.length?gap:0)));let offset=0;
  for(const p of parts){output.set(p,offset);offset+=p.length+gap;}
  if(!output.length)throw new Error('저장할 음성 구간을 확인해 주세요.');
  return {blob:wavBlob(output,rate),duration:output.length/rate};
}
