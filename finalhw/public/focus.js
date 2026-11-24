import {analyze,clock,findPhrase,parseTranscript,validSegments,rangesFor} from './engine.js';
import {decode,cutAudio} from './audio.js';
import {listSounds,saveSound,removeSound,saveMany,exportArchive,readBackup} from './storage.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const icons={tape:'<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8" cy="12" r="2.5"/><circle cx="16" cy="12" r="2.5"/><path d="M8 14.5h8"/>',friends:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 5"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',play:'<path d="m9 5 10 7-10 7z"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="1"/>'};
$$('[data-icon]').forEach(el=>el.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[el.dataset.icon]||icons.tape}</svg>`);
const state={view:'record',recording:false,starting:false,finishing:false,saving:false,blob:null,buffer:null,duration:0,segments:[],words:[],wordIndex:0,archive:[],archiveIndex:0,demo:false,stream:null,recorder:null,recognition:null,blocked:false,chunks:[],startedAt:0,finalAt:0,speechStart:null,interval:null,animation:null,audioContext:null,analyser:null,playerURL:null,ranges:[],rangeIndex:0,edits:[],editIndex:0};
let toastTimer;
const text=(s,v)=>{$(s).textContent=v;};
const localDate=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const busy=()=>state.recording||state.starting||state.finishing||state.saving;
const elapsed=()=>Math.min(900,(performance.now()-state.startedAt)/1000);
function toast(message){text('#toast',message);$('#toast').classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.add('hidden'),4300);}
function showView(view){
 if(!['record','review','archive'].includes(view))view='record';
 if((state.recording||state.starting||state.finishing)&&view!=='record'){toast('녹음을 마친 뒤 열 수 있어요.');return;}
 state.view=view;['record','review','archive'].forEach(v=>$('#'+v+'View').classList.toggle('hidden',v!==view));
 ['record','review','archive'].forEach(v=>$('#step'+v[0].toUpperCase()+v.slice(1)).classList.toggle('active',v===view));
 const hash=view==='review'?'discover':view;history.replaceState(null,'','#'+hash);
 if(view==='review')renderWord();if(view==='archive')renderArchive();if(view==='record')requestAnimationFrame(drawIdle);
}
function syncRecord(){
 document.body.classList.toggle('recording',state.recording);
 $('#recordButton').disabled=state.starting||state.finishing||state.saving;
 text('#recordTitle',state.recording?'평소처럼 이야기해요.':state.finishing?'소리를 정리하는 중…':'오늘의 소리를 모아요.');
 text('#recordCaption',state.recording?'녹음 중':state.starting?'마이크를 연결하는 중':'우리의 작업실');
 text('#recordLabel',state.recording?'녹음 마치기':state.blob||state.demo?'새로 녹음하기':'녹음하기');
 $('#recordButton').setAttribute('aria-label',state.recording?'녹음 마치기':'녹음 시작');
 text('#timer',clock(state.recording?elapsed():state.duration));
 ['#friendsButton','#more'].forEach(s=>$(s).disabled=busy());
}
function stopPlayback(){
 const p=$('#audioPlayer');p.pause();p.removeAttribute('src');p.load();p.onloadedmetadata=null;
 if(state.playerURL)URL.revokeObjectURL(state.playerURL);state.playerURL=null;state.ranges=[];
 if('speechSynthesis'in window)speechSynthesis.cancel();$('#stopPlayback').classList.add('hidden');
}
function dropSession(){
 stopPlayback();try{state.recognition?.abort();}catch{}state.recognition=null;
 state.blob=null;state.buffer=null;state.segments=[];state.words=[];state.wordIndex=0;state.demo=false;state.duration=0;state.chunks=[];
 syncRecord();drawIdle();
}
function drawWave(data){
 const canvas=$('#waveform'),r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
 const ratio=Math.min(devicePixelRatio||1,2);canvas.width=r.width*ratio;canvas.height=r.height*ratio;const c=canvas.getContext('2d');c.scale(ratio,ratio);
 const bars=Math.max(4,Math.floor(r.width/5));for(let i=0;i<bars;i++){
  const v=data?Math.abs(data[Math.min(data.length-1,Math.floor(i/bars*data.length))]-128)/128:(Math.sin(i*1.6)+1)*.15+.08;
  const h=Math.max(2,v*r.height);c.fillStyle='#c8e89b';c.fillRect(i*5,r.height/2-h/2,2,h);
 }
}
function drawIdle(){if(!state.recording)drawWave(null);}
function animate(){if(!state.recording)return;const d=new Uint8Array(state.analyser.fftSize);state.analyser.getByteTimeDomainData(d);drawWave(d);state.animation=requestAnimationFrame(animate);}
function recognition(){
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Speech){toast('자동 인식 미지원 · 녹음 후 녹음문을 입력해 주세요.');return;}
 const r=new Speech();state.recognition=r;state.blocked=false;r.lang='ko-KR';r.continuous=true;r.interimResults=true;
 r.onspeechstart=()=>state.speechStart=elapsed();
 r.onresult=e=>{
  if(state.recognition!==r)return;
  for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal){
   const phrase=e.results[i][0].transcript.trim();if(!phrase)continue;const end=elapsed();
   const start=Math.min(Math.max(state.finalAt,state.speechStart??Math.max(0,end-phrase.length/5)),Math.max(0,end-.1));
   state.segments.push({start,end,text:phrase});state.finalAt=end;state.speechStart=null;
  }
  if(!state.recording&&!state.finishing){analyzeWords();if(state.view==='review')renderWord();}
 };
 r.onerror=e=>{if(state.recognition===r&&['not-allowed','service-not-allowed','audio-capture','network','language-not-supported'].includes(e.error)){state.blocked=true;toast('자동 인식 연결 실패 · 녹음은 계속됩니다.');}};
 r.onend=()=>{if(state.recognition===r&&state.recording&&!state.blocked)setTimeout(()=>{if(state.recording&&state.recognition===r)try{r.start();}catch{}},350);};
 try{r.start();}catch{toast('녹음 후 녹음문을 직접 입력할 수 있어요.');}
}
async function startRecording(){
 if(busy())return;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('마이크를 지원하는 브라우저에서 열어주세요.');return;}
 if((state.blob||state.demo)&&!confirm('임시 녹음을 비우고 새로 녹음할까요?'))return;
 state.starting=true;syncRecord();
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
  dropSession();state.stream=stream;state.finalAt=0;state.speechStart=null;
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
  const recorder=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:64000});state.recorder=recorder;
  recorder.ondataavailable=e=>{if(e.data.size)state.chunks.push(e.data);};
  recorder.onstop=()=>{
   state.blob=new Blob(state.chunks,{type:recorder.mimeType||'audio/webm'});state.chunks=[];state.finishing=false;state.recorder=null;
   state.stream?.getTracks().forEach(t=>t.stop());state.stream=null;analyzeWords();syncRecord();showView('review');
   if(!state.segments.length)toast('받아쓴 말이 없어요. 녹음문을 입력해 주세요.');
  };
  recorder.onerror=()=>{toast('녹음 오류 · 남은 소리를 확인해 주세요.');stopRecording();};
  state.audioContext=new AudioContext();const src=state.audioContext.createMediaStreamSource(stream);state.analyser=state.audioContext.createAnalyser();state.analyser.fftSize=256;src.connect(state.analyser);
  state.startedAt=performance.now();state.recording=true;state.starting=false;recorder.start(1000);recognition();syncRecord();animate();
  state.interval=setInterval(()=>{text('#timer',clock(elapsed()));if(elapsed()>=900){toast('15분이 되어 녹음을 마쳐요.');stopRecording();}},250);
 }catch(e){
  state.recording=false;state.starting=false;state.stream?.getTracks().forEach(t=>t.stop());state.stream=null;
  if(state.audioContext){state.audioContext.close().catch(()=>{});state.audioContext=null;}syncRecord();
  toast(e.name==='NotAllowedError'?'주소창에서 마이크 권한을 허용해 주세요.':'마이크 연결을 확인해 주세요.');
 }
}
function stopRecording(){
 if(!state.recording)return;state.duration=elapsed();state.recording=false;state.finishing=true;clearInterval(state.interval);cancelAnimationFrame(state.animation);
 try{state.recognition?.stop();}catch{}if(state.recorder&&state.recorder.state!=='inactive')state.recorder.stop();
 if(state.audioContext){state.audioContext.close().catch(()=>{});state.audioContext=null;}syncRecord();drawIdle();
}
function analyzeWords(){
 const current=state.words[state.wordIndex]?.phrase;state.words=analyze(state.segments);
 if(state.demo){const sample=findPhrase(state.segments,'진짜 마지막');state.words=[sample,...state.words.filter(w=>w.phrase!==sample.phrase)];}
 state.wordIndex=Math.max(0,state.words.findIndex(w=>w.phrase===current));
}
const demoSegments=[{start:0,end:4,text:'진짜 마지막으로 이것만 수정할게.'},{start:5,end:9,text:'괜찮아 일단 해봐. 지금 것도 좋아.'},{start:10,end:14,text:'이거 글씨 조금 더 키워볼까? 진짜 마지막.'},{start:16,end:20,text:'또 바꾸네. 괜찮아 일단 해봐.'},{start:22,end:26,text:'진짜 마지막. 이제 저장한다.'},{start:28,end:32,text:'잠깐만 이 색은 어때? 괜찮아 일단 해봐.'}];
function loadDemo(){if(busy())return;if(state.blob&&!confirm('임시 녹음을 비우고 예시를 열까요?'))return;dropSession();state.demo=true;state.duration=33;state.segments=demoSegments.map(s=>({...s}));analyzeWords();syncRecord();showView('review');}
function renderWord(){
 const c=state.words[state.wordIndex];text('#reviewMeta',c?`${c.count}번 나온 말`:'반복된 말이 아직 없어요');
 text('#word',c?`“${c.phrase}”`:'잠깐의 이야기부터.');text('#quote',c?.occurrences[0]?.text||'녹음문을 확인해 주세요.');
 text('#wordPage',c?`${state.wordIndex+1} / ${state.words.length}`:'0 / 0');
 $('#previousWord').disabled=state.wordIndex<=0;$('#nextWord').disabled=state.wordIndex>=state.words.length-1;
 $('#listen').disabled=!c;$('#keep').disabled=!c||state.saving;$('#demoMark').classList.toggle('hidden',!state.demo);
 $('#listen').setAttribute('aria-label',c?`${c.phrase} 듣기`:'반복된 말 없음');
}
function playBlob(blob,ranges=[]){
 stopPlayback();state.playerURL=URL.createObjectURL(blob);state.ranges=ranges;state.rangeIndex=0;
 const p=$('#audioPlayer');p.src=state.playerURL;p.onloadedmetadata=()=>{if(state.ranges.length)p.currentTime=state.ranges[0].start;p.play().catch(()=>toast('재생하지 못했어요. 다시 눌러주세요.'));};
 $('#stopPlayback').classList.remove('hidden');
}
function listen(){
 const c=state.words[state.wordIndex];if(!c)return;
 if(state.demo){
  stopPlayback();if(!('speechSynthesis'in window)){toast('이 기기는 합성 음성을 지원하지 않아요.');return;}
  const u=new SpeechSynthesisUtterance([...new Set(c.occurrences.map(o=>o.text))].slice(0,5).join(' … '));u.lang='ko-KR';u.rate=1;const voice=speechSynthesis.getVoices().find(v=>v.lang.startsWith('ko'));if(voice)u.voice=voice;
  u.onend=()=>$('#stopPlayback').classList.add('hidden');u.onerror=()=>{stopPlayback();toast('기기의 한국어 음성을 사용할 수 없어요.');};speechSynthesis.speak(u);$('#stopPlayback').classList.remove('hidden');return;
 }
 if(state.blob)playBlob(state.blob,rangesFor(c,state.duration));else toast('원본 음성이 없어요.');
}
$('#audioPlayer').addEventListener('timeupdate',()=>{
 if(!state.ranges.length)return;const p=$('#audioPlayer'),r=state.ranges[state.rangeIndex];
 if(p.currentTime>=r.end){state.rangeIndex++;if(state.rangeIndex<state.ranges.length){p.currentTime=state.ranges[state.rangeIndex].start;p.play().catch(()=>{});}else stopPlayback();}
});
$('#audioPlayer').addEventListener('ended',stopPlayback);
async function saveCurrent(){
 if(state.saving)return;const c=state.words[state.wordIndex];if(!c)return;state.saving=true;$('#saveConfirmed').disabled=true;
 try{
  let audio=null,duration=0;if(state.blob){if(!state.buffer)state.buffer=await decode(state.blob);const cut=cutAudio(state.buffer,rangesFor(c,state.duration));audio=cut.blob;duration=cut.duration;}
  const record={id:crypto.randomUUID(),phrase:c.phrase,count:c.count,date:localDate(),context:$('#saveContext').value.trim()||'작업실에서',note:'',room:'우리 작업실',audio,duration,isDemo:state.demo};
  await saveSound(record);$('#saveDialog').close();await refreshArchive();state.archiveIndex=state.archive.findIndex(r=>r.id===record.id);showView('archive');toast('소리를 간직했어요.');
 }catch(e){toast(`저장하지 못했어요. ${e.message}`);}finally{state.saving=false;$('#saveConfirmed').disabled=false;renderWord();}
}
async function refreshArchive(){try{state.archive=(await listSounds()).sort((a,b)=>b.date.localeCompare(a.date));}catch{state.archive=[];toast('브라우저 저장 공간을 확인해 주세요.');}state.archiveIndex=Math.min(state.archiveIndex,Math.max(0,state.archive.length-1));if(state.view==='archive')renderArchive();}
function renderArchive(){
 const r=state.archive[state.archiveIndex],empty=!r;
 $('#archiveSound').classList.toggle('hidden',empty);$('#archiveEmpty').classList.toggle('hidden',!empty);$('#archivePager').classList.toggle('hidden',empty);$('#removeSaved').classList.toggle('hidden',empty);
 text('#archiveDate',r?r.date.replaceAll('-','.'):'우리의 테이프장');text('#savedWord',r?`“${r.phrase}”`:'');text('#savedContext',r?.context||'');
 text('#savedPage',r?`${state.archiveIndex+1} / ${state.archive.length}`:'');$('#playSaved').disabled=!r?.audio;
 $('#playSaved').setAttribute('aria-label',r?.audio?'보관한 소리 듣기':'예시 문구 · 음성 없음');
 $('#previousSaved').disabled=state.archiveIndex<=0;$('#nextSaved').disabled=state.archiveIndex>=state.archive.length-1;
}
function moveWord(delta){stopPlayback();state.wordIndex=Math.max(0,Math.min(state.words.length-1,state.wordIndex+delta));renderWord();}
function moveSaved(delta){stopPlayback();state.archiveIndex=Math.max(0,Math.min(state.archive.length-1,state.archiveIndex+delta));renderArchive();}
function renderEditor(){const s=state.edits[state.editIndex];$('#segmentStart').value=s.start.toFixed(1);$('#segmentEnd').value=s.end.toFixed(1);$('#segmentText').value=s.text;text('#segmentPage',`${state.editIndex+1} / ${state.edits.length}`);$('#previousSegment').disabled=state.editIndex===0;$('#nextSegment').disabled=state.editIndex===state.edits.length-1;}
function collectEdit(){const s={start:Number($('#segmentStart').value),end:Number($('#segmentEnd').value),text:$('#segmentText').value.trim()};validSegments([s],state.duration||900);state.edits[state.editIndex]=s;}
function openEditor(){if(!state.blob&&!state.demo){toast('먼저 녹음해 주세요.');return;}stopPlayback();state.edits=state.segments.length?state.segments.map(s=>({...s})):[{start:0,end:Math.min(5,state.duration||5),text:''}];state.editIndex=0;renderEditor();$('#editorDialog').showModal();}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('#home').addEventListener('click',()=>showView('record'));
$('#stepRecord').addEventListener('click',()=>{stopPlayback();showView('record');});
$('#stepReview').addEventListener('click',()=>{stopPlayback();showView('review');});
$('#stepArchive').addEventListener('click',()=>{stopPlayback();showView('archive');});
$('#more').addEventListener('click',()=>$('#optionsDialog').showModal());
$('#recordButton').addEventListener('click',()=>{if(state.recording)stopRecording();else if(!busy())$('#consentDialog').showModal();});
$('#startConfirmed').addEventListener('click',()=>{$('#consentDialog').close();startRecording();});
$('#listen').addEventListener('click',listen);$('#stopPlayback').addEventListener('click',stopPlayback);
$('#previousWord').addEventListener('click',()=>moveWord(-1));$('#nextWord').addEventListener('click',()=>moveWord(1));
$('#keep').addEventListener('click',()=>{stopPlayback();$('#saveContext').value='';$('#saveDialog').showModal();});$('#saveConfirmed').addEventListener('click',saveCurrent);
$('#previousSaved').addEventListener('click',()=>moveSaved(-1));$('#nextSaved').addEventListener('click',()=>moveSaved(1));
$('#playSaved').addEventListener('click',()=>{const r=state.archive[state.archiveIndex];if(r?.audio)playBlob(r.audio);});
$('#firstRecord').addEventListener('click',()=>showView('record'));
$('#removeSaved').addEventListener('click',async()=>{const r=state.archive[state.archiveIndex];if(r&&confirm(`“${r.phrase}” 기록을 삭제할까요?`))try{stopPlayback();await removeSound(r.id);await refreshArchive();}catch{toast('삭제하지 못했어요.');}});
$('#demo').addEventListener('click',()=>{$('#optionsDialog').close();loadDemo();});
$('#editTranscript').addEventListener('click',openEditor);
$('#previousSegment').addEventListener('click',()=>{try{collectEdit();state.editIndex--;renderEditor();}catch(e){toast(e.message);}});
$('#nextSegment').addEventListener('click',()=>{try{collectEdit();state.editIndex++;renderEditor();}catch(e){toast(e.message);}});
$('#addSegment').addEventListener('click',()=>{try{collectEdit();const start=state.edits.at(-1).end;if(start>=state.duration)throw new Error('마지막 구간의 끝 시간을 먼저 줄여주세요.');state.edits.push({start,end:Math.min(state.duration,start+5),text:''});state.editIndex=state.edits.length-1;renderEditor();}catch(e){toast(e.message);}});
$('#applyTranscript').addEventListener('click',()=>{try{collectEdit();state.segments=validSegments(state.edits,state.duration||900);analyzeWords();$('#editorDialog').close();showView('review');}catch(e){toast(e.message);}});
$('#importTranscript').addEventListener('click',()=>$('#transcriptFile').click());
$('#transcriptFile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>2000000)throw new Error('2MB 이하 녹음문을 넣어주세요.');state.edits=parseTranscript(await f.text(),state.duration||900);if(!state.edits.length)throw new Error('녹음문이 비어 있어요.');state.editIndex=0;renderEditor();}catch(err){toast(err.message);}});
$('#upload').addEventListener('click',()=>$('#audioFile').click());
$('#audioFile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f||busy())return;if(state.blob&&!confirm('현재 임시 녹음을 비우고 파일을 열까요?'))return;try{if(f.size>30*1024*1024)throw new Error('30MB 이하 음성을 넣어주세요.');const buffer=await decode(f);if(buffer.duration>900)throw new Error('15분 이하 음성을 넣어주세요.');dropSession();state.blob=f;state.buffer=buffer;state.duration=buffer.duration;$('#optionsDialog').close();showView('review');openEditor();toast('음성 파일의 녹음문을 함께 넣어주세요.');}catch(err){toast(err.message||'음성 파일을 읽지 못했어요.');}});
$('#backup').addEventListener('click',async()=>{if(!state.archive.length){toast('아직 보관한 소리가 없어요.');return;}try{download(await exportArchive(state.archive),`그때그시절_${localDate()}.json`);$('#optionsDialog').close();}catch{toast('백업하지 못했어요.');}});
$('#restore').addEventListener('click',()=>$('#backupFile').click());
$('#backupFile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>50*1024*1024)throw new Error('50MB 이하 백업을 넣어주세요.');await saveMany(readBackup(await f.text()));await refreshArchive();$('#optionsDialog').close();showView('archive');toast('소리를 불러왔어요.');}catch(err){toast(err.message);}});
$$('[data-close]').forEach(b=>b.addEventListener('click',()=>{if(!(state.saving&&b.dataset.close==='saveDialog'))$('#'+b.dataset.close).close();}));
$$('dialog').forEach(d=>{d.addEventListener('cancel',e=>{if(state.saving)e.preventDefault();});d.addEventListener('click',e=>{if(e.target!==d||state.saving)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();});});
window.addEventListener('hashchange',()=>showView(location.hash==='#discover'?'review':location.hash.slice(1)));
window.addEventListener('resize',drawIdle);
window.addEventListener('beforeunload',e=>{if(state.recording||state.blob||state.saving){e.preventDefault();e.returnValue='';}});
window.addEventListener('pagehide',()=>{state.recording=false;state.stream?.getTracks().forEach(t=>t.stop());try{state.recognition?.abort();}catch{}clearInterval(state.interval);cancelAnimationFrame(state.animation);});
showView(location.hash==='#discover'?'review':location.hash.slice(1)||'record');syncRecord();refreshArchive();
