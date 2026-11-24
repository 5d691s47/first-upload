let connection;
async function db() {
  if(connection)return connection;
  connection=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('geuttae-sound-archive',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('sounds',{keyPath:'id'});
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });return connection;
}
async function operation(mode, fn) {
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('sounds',mode),request=fn(tx.objectStore('sounds')); let result;
    if(request)request.onsuccess=()=>{result=request.result;};
    tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error || new Error('저장을 완료하지 못했어요.'));
  });
}
export const listSounds=()=>operation('readonly',s=>s.getAll());
export const saveSound=item=>operation('readwrite',s=>s.put(item));
export const removeSound=id=>operation('readwrite',s=>s.delete(id));
export const saveMany=items=>operation('readwrite',s=>{for(const x of items)s.put(x);});
export function toBase64(blob) {return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob);});}
export async function exportArchive(items) {
  const records=await Promise.all(items.map(async item=>({...item,audio:item.audio?await toBase64(item.audio):null})));
  return new Blob([JSON.stringify({format:'geuttae-archive',version:1,exportedAt:new Date().toISOString(),records})],{type:'application/json'});
}
export function readBackup(raw) {
  const data=JSON.parse(raw);
  if(data.format!=='geuttae-archive' || data.version!==1 || !Array.isArray(data.records) || data.records.length>500)throw new Error('그때 그 시절 백업 파일을 선택해 주세요.');
  return data.records.map(r=>{
    if(typeof r.phrase!=='string' || r.phrase.length>100 || !Number.isFinite(r.count) || r.count<1 || !Number.isFinite(r.duration) || r.duration<0 || r.duration>65 || !/^\d{4}-\d{2}-\d{2}/.test(r.date) || typeof r.id!=='string')throw new Error('백업의 기록 형식을 확인해 주세요.');
    let audio=null;
    if(r.audio) {
      if(typeof r.audio!=='string' || !r.audio.startsWith('data:audio/wav;base64,') || r.audio.length>4000000)throw new Error('백업 음성 형식을 확인해 주세요.');
      const binary=atob(r.audio.split(',')[1]);audio=new Blob([Uint8Array.from(binary,c=>c.charCodeAt(0))],{type:'audio/wav'});
    }
    return {id:r.id.slice(0,100),phrase:r.phrase,count:r.count,date:r.date.slice(0,10),context:String(r.context??'').slice(0,100),note:String(r.note??'').slice(0,500),duration:r.duration,audio,room:String(r.room??'우리 작업실').slice(0,60),isDemo:!!r.isDemo};
  });
}
