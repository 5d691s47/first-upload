const COMMON = new Set('나는 내가 나를 나의 저는 제가 저를 저의 우리 우리가 우리는 너는 네가 그게 이게 저게 그리고 그래서 근데 그런데 아니 그냥 정말 진짜 이제 조금 약간 너무 지금 여기 저기 그거 이거 저거 뭐가 뭔가 일단 맞아 응 네 어 음 아 오 좀 더 다 할 수 것 거 거야 거지 하는 있는 없는 같은 그러면 그러니까 어떻게 왜 오늘'.split(' '));
export const normalize = text => String(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
export const clock = n => `${Math.floor(Math.max(0,n)/60).toString().padStart(2,'0')}:${Math.floor(Math.max(0,n)%60).toString().padStart(2,'0')}`;
export function validSegments(items, duration = 900) {
  if (!Array.isArray(items) || items.length > 3000) throw new Error('녹음문은 최대 3,000개 구간까지 불러올 수 있어요.');
  return items.map((s,i) => {
    const start = Number(s.start), end = Number(s.end), text = String(s.text ?? '').trim();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > duration + 1 || text.length > 3000) throw new Error(`${i+1}번째 구간의 시간이나 내용을 확인해 주세요.`);
    return {start, end:Math.min(end,duration),text};
  }).filter(s=>s.text).sort((a,b)=>a.start-b.start);
}
export function analyze(segments, includeCommon = false) {
  const pool = new Map();
  segments.forEach((s,si) => {
    const words=normalize(s.text).split(' ').filter(Boolean);
    for(let n=1;n<=4;n++) for(let i=0;i+n<=words.length;i++) {
      const tokens=words.slice(i,i+n), phrase=tokens.join(' ');
      if(phrase.length<2 || phrase.length>35 || /^\d+$/.test(phrase)) continue;
      if(!includeCommon && tokens.every(t=>COMMON.has(t))) continue;
      const item=pool.get(phrase) || {phrase,count:0,occurrences:[],wordCount:n};
      item.count++;
      item.occurrences.push({start:s.start,end:s.end,text:s.text,segment:si,token:i});
      pool.set(phrase,item);
    }
  });
  const all=[...pool.values()].filter(x=>x.count>=2);
  const signatures = item => item.occurrences.map(o=>o.segment).sort((a,b)=>a-b).join(',');
  return all.filter(a=>!all.some(b=>b!==a && b.wordCount>a.wordCount && b.count===a.count && (' '+b.phrase+' ').includes(' '+a.phrase+' ') && signatures(a)===signatures(b)))
    .sort((a,b)=>b.count-a.count || b.wordCount-a.wordCount || b.phrase.length-a.phrase.length).slice(0,30);
}
export function findPhrase(segments, query) {
  const phrase=normalize(query);
  if(phrase.length<2 || phrase.length>50) throw new Error('표현은 2~50자로 입력해 주세요.');
  const item={phrase:query.trim(),count:0,occurrences:[],wordCount:phrase.split(' ').length};
  segments.forEach((s,si)=>{
    const text=normalize(s.text); let index=0;
    while((index=text.indexOf(phrase,index))!==-1) {
      item.count++; item.occurrences.push({start:s.start,end:s.end,text:s.text,segment:si});
      index+=phrase.length;
    }
  });
  return item;
}
export function rangesFor(item, duration) {
  const ranges=item.occurrences.map(o=>({start:Math.max(0,o.start-.35),end:Math.min(duration,o.end+.35,o.start+9)}));
  const unique=[];
  for(const r of ranges) if(r.end>r.start && !unique.some(u=>r.start<=u.end && r.end>=u.start)) unique.push(r);
  return unique.slice(0,6);
}
export function parseTranscript(text,duration=900) {
  const raw=text.trim();
  if(raw.startsWith('[') || raw.startsWith('{')) {
    const j=JSON.parse(raw); return validSegments(Array.isArray(j)?j:j.segments,duration);
  }
  const result=[];
  const ts = t => t.split(':').reduce((a,v)=>a*60+Number(v.replace(',','.')),0);
  const blocks=raw.replace(/\r/g,'').split(/\n\s*\n/);
  for(const block of blocks) {
    const lines=block.split('\n'); const ix=lines.findIndex(l=>l.includes('-->'));
    if(ix<0) continue;
    const [start,end]=lines[ix].split('-->').map(v=>ts(v.trim().split(/\s/)[0]));
    result.push({start,end,text:lines.slice(ix+1).join(' ').replace(/<[^>]+>/g,'')});
  }
  if(result.length) return validSegments(result,duration);
  throw new Error('시간이 포함된 SRT, VTT 또는 JSON 녹음문을 선택해 주세요.');
}
