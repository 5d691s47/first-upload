import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleFriendsRequest,normalizeCode,pairKey} from '../server/friends.mjs';
function setup(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(`CREATE TABLE profiles(id TEXT PRIMARY KEY,code TEXT UNIQUE NOT NULL,nickname TEXT NOT NULL,created_at INTEGER NOT NULL); CREATE TABLE friendships(id TEXT PRIMARY KEY,from_id TEXT NOT NULL REFERENCES profiles(id),to_id TEXT NOT NULL REFERENCES profiles(id),pair_key TEXT UNIQUE NOT NULL,status TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL); CREATE TABLE request_limits(key TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires_at INTEGER NOT NULL);`);
 const DB={prepare(sql){let args=[];return{bind(...values){args=values;return this;},async first(){return sqlite.prepare(sql).get(...args)||null;},async all(){return{results:sqlite.prepare(sql).all(...args)};},async run(){return{meta:sqlite.prepare(sql).run(...args)};}};}};
 const request=async(user,path,method='GET',data,origin='https://studio.test')=>{
  const headers={};if(user)headers['oai-authenticated-user-id']=user;
  if(method!=='GET')headers.Origin=origin;
  if(data!==undefined)headers['Content-Type']='application/json';
  const res=await handleFriendsRequest(new Request('https://studio.test/api/'+path,{method,headers,...(data!==undefined?{body:JSON.stringify(data)}:{})}),{DB});
  return {status:res.status,...await res.json()};
 };return{sqlite,request};
}
test('인증 없는 접근과 다른 출처의 변경 요청을 차단한다',async()=>{
 const {request}=setup();assert.equal((await request(null,'me')).status,401);
 assert.equal((await request('alice','profile','POST',{nickname:'A'},'https://else.test')).status,403);
});
test('조회는 계정을 만들지 않고 별명 수정은 기존 코드를 유지한다',async()=>{
 const {request,sqlite}=setup();assert.equal((await request('alice','me')).profile,null);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM profiles').get().n,0);
 const a=await request('alice','profile','POST',{nickname:'테스트 가'});assert.equal(a.status,201);
 assert.match(a.profile.code,/^GT[A-HJ-NP-Z2-9]{8}$/);
 const edited=await request('alice','profile','POST',{nickname:'테스트 수정'});assert.equal(edited.profile.code,a.profile.code);
});
test('두 계정의 요청·수락·재조회·연결 해제가 실제 저장 상태로 반영된다',async()=>{
 const {request}=setup();const a=await request('alice','profile','POST',{nickname:'가'}),b=await request('bob','profile','POST',{nickname:'나'});
 await request('eve','profile','POST',{nickname:'다'});
 const sent=await request('alice','friends/requests','POST',{code:b.profile.code});assert.equal(sent.request.status,'pending');
 const id=sent.request.id;
 assert.equal((await request('alice',`friends/${id}/respond`,'POST',{action:'accept'})).status,403);
 assert.equal((await request('eve',`friends/${id}/respond`,'POST',{action:'accept'})).status,404);
 const incoming=await request('bob','friends');assert.equal(incoming.friends[0].direction,'incoming');assert.equal(incoming.friends[0].nickname,'가');
 assert.equal((await request('bob',`friends/${id}/respond`,'POST',{action:'accept'})).status,200);
 assert.equal((await request('alice','friends')).friends[0].status,'accepted');
 assert.equal((await request('eve',`friends/${id}`,'DELETE')).status,404);
 assert.equal((await request('alice',`friends/${id}`,'DELETE')).status,200);
 assert.equal((await request('bob','friends')).friends.length,0);
 assert.equal((await request('alice','me')).profile.code,a.profile.code);
});
test('중복 요청은 같은 연결을 반환하고 자기 코드와 잘못된 코드는 거부한다',async()=>{
 const {request}=setup();const a=await request('alice','profile','POST',{nickname:'가'}),b=await request('bob','profile','POST',{nickname:'나'});
 assert.equal((await request('alice','friends/requests','POST',{code:a.profile.code})).status,400);
 assert.equal((await request('alice','friends/requests','POST',{code:'invalid'})).status,400);
 const one=await request('alice','friends/requests','POST',{code:b.profile.code});
 const two=await request('alice','friends/requests','POST',{code:b.profile.code});assert.equal(one.request.id,two.request.id);
 const reciprocal=await request('bob','friends/requests','POST',{code:a.profile.code});assert.equal(reciprocal.request.direction,'incoming');
 assert.equal((await request('alice','friends')).friends.length,1);
});
test('코드 대입 시도는 계정별 시간 제한에 걸린다',async()=>{
 const {request}=setup();await request('alice','profile','POST',{nickname:'가'});
 for(let i=0;i<12;i++)assert.equal((await request('alice','friends/requests','POST',{code:'GTAAAAAAAA'})).status,404);
 assert.equal((await request('alice','friends/requests','POST',{code:'GTAAAAAAAA'})).status,429);
});
test('입력 코드의 구분 기호를 정리하고 관계 키는 순서에 영향받지 않는다',()=>{
 assert.equal(normalizeCode(' gt-abcd-efgh '),'GTABCDEFGH');assert.equal(pairKey('a','b'),pairKey('b','a'));
 assert.notEqual(pairKey('a:b','c'),pairKey('a','b:c'));
});
