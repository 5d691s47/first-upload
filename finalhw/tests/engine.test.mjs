import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,findPhrase,parseTranscript,validSegments,rangesFor} from '../public/engine.js';
import {cutAudio,wavBlob} from '../public/audio.js';
import {readBackup} from '../public/storage.js';
const segments=[{start:0,end:3,text:'나는 진짜 마지막 시안을 만들었어'},{start:5,end:8,text:'나는 진짜 마지막 시안을 보고 있어'},{start:10,end:13,text:'나는 이제 진짜 마지막 시안을 저장할게'}];
test('반복 구절을 횟수순으로 모으며 같은 출현의 짧은 중복 구절은 접는다',()=>{
 const results=analyze(segments);
 const phrase=results.find(c=>c.phrase==='진짜 마지막 시안을');
 assert.equal(phrase.count,3);assert.equal(phrase.occurrences.length,3);
 assert.ok(!results.some(c=>c.phrase==='마지막'));
 assert.ok(!results.some(c=>c.phrase==='나는'));
});
test('일상 표현을 사용자가 다시 볼 수 있다',()=>{
 const s=[{start:0,end:2,text:'나는 여기'},{start:3,end:5,text:'나는 저기'}];
 assert.equal(analyze(s).length,0);
 assert.ok(analyze(s,true).some(c=>c.phrase==='나는'));
});
test('직접 찾는 표현은 한 문장 내 반복과 조사 변형도 찾는다',()=>{
 const r=findPhrase([{start:0,end:5,text:'진짜 마지막으로. 진짜 마지막!'}],'진짜 마지막');
 assert.equal(r.count,2);assert.equal(rangesFor(r,5).length,1);
});
test('SRT와 VTT의 시간과 한국어를 보존한다',()=>{
 const srt='1\n00:00:01,200 --> 00:00:03,500\n일단 걸어봐\n\n2\n00:00:06,000 --> 00:00:08,000\n일단 걸어봐';
 const parsed=parseTranscript(srt,10);assert.equal(parsed[0].start,1.2);assert.equal(parsed[1].text,'일단 걸어봐');
 const vtt='WEBVTT\n\n00:01.200 --> 00:03.500\n일단 걸어봐';assert.equal(parseTranscript(vtt,10)[0].end,3.5);
});
test('파일 범위 밖 시간과 잘못된 구간을 거부한다',()=>{
 assert.throws(()=>validSegments([{start:2,end:1,text:'말'}],10));
 assert.throws(()=>validSegments([{start:0,end:20,text:'말'}],10));
 assert.throws(()=>parseTranscript('시간 없는 글',10));
});
test('선택한 구간만 모노 WAV로 보존하며 길이와 헤더가 정확하다',async()=>{
 const samples=new Float32Array(48000*3).fill(.3);
 const buffer={duration:3,sampleRate:48000,length:samples.length,numberOfChannels:1,getChannelData:()=>samples};
 const cut=cutAudio(buffer,[{start:.5,end:1},{start:2,end:2.5}]);
 assert.equal(cut.duration,1.22);assert.equal(cut.blob.size,44+1.22*16000*2);
 const bytes=new Uint8Array(await cut.blob.arrayBuffer());assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'RIFF');
 const header=new DataView(bytes.buffer);assert.equal(header.getUint32(24,true),16000);assert.equal(header.getUint16(22,true),1);
});
test('백업 음성이 복원되고 비음성 data URL은 거부된다',async()=>{
 const blob=wavBlob(new Float32Array(160));const audio='data:audio/wav;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');
 const r={id:'abc',phrase:'일단 해봐',count:3,date:'2026-11-24',duration:.01,audio};
 const wrap=records=>JSON.stringify({format:'geuttae-archive',version:1,records});
 assert.equal(readBackup(wrap([r]))[0].audio.size,blob.size);
 assert.throws(()=>readBackup(wrap([{...r,audio:'data:text/html;base64,AAAA'}])));
});
