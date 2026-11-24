const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const code=v=>`${v.slice(0,2)}-${v.slice(2,6)}-${v.slice(6)}`;
let profile=null,friends=[],index=0,pane='self',loading=false;
const status=(message,error=false)=>{$('#friendStatus').textContent=message;$('#friendStatus').classList.toggle('error',error);};
async function api(path,options={}){
 const r=await fetch('/api/'+path,{credentials:'same-origin',cache:'no-store',...options,headers:{...(options.body?{'Content-Type':'application/json'}:{})}});
 const data=await r.json().catch(()=>({error:'연결을 확인해 주세요.'}));if(!r.ok){const e=new Error(data.error||'연결하지 못했어요.');e.code=data.code;throw e;}return data;
}
function showPane(value){pane=value;$$('[data-friend-pane]').forEach(b=>b.classList.toggle('active',b.dataset.friendPane===pane));$$('.friend-pane').forEach(p=>p.classList.toggle('hidden',p.id!=='friend-'+pane));}
function render(){
 $('#myCodeArea').classList.toggle('hidden',!profile);$('#saveProfile').textContent=profile?'별명 수정':'코드 만들기';
 if(profile){$('#profileNickname').value=profile.nickname;$('#myFriendCode').textContent=code(profile.code);}
 $('#friendCount').textContent=friends.length?`(${friends.length})`:'';index=Math.max(0,Math.min(index,friends.length-1));const f=friends[index];
 $('#friendList').innerHTML=f?`<div class="friend-row"><strong>${safe(f.nickname)}</strong><small>${safe(code(f.code))}<br>${f.status==='accepted'?'연결된 친구':f.direction==='incoming'?'받은 요청':'수락을 기다리는 중'}</small><div class="friend-row-actions">${f.status==='pending'&&f.direction==='incoming'?`<button class="primary" data-respond="${safe(f.id)}" data-action="accept">수락</button><button class="text-link" data-respond="${safe(f.id)}" data-action="decline">거절</button>`:`<button class="text-link" data-disconnect="${safe(f.id)}">${f.status==='accepted'?'연결 해제':'요청 취소'}</button>`}</div></div>`:'<p class="friend-empty">아직 연결된 친구가 없어요.</p>';
 $('#friendPage').textContent=f?`${index+1} / ${friends.length}`:'0 / 0';$('#previousFriend').disabled=index<=0;$('#nextFriend').disabled=index>=friends.length-1;
}
async function refresh(){
 if(loading)return;loading=true;status('연결하는 중…');
 try{profile=(await api('me')).profile;friends=profile?(await api('friends')).friends:[];friends.sort((a,b)=>(a.status==='pending'&&a.direction==='incoming'?-1:0)-(b.status==='pending'&&b.direction==='incoming'?-1:0));$('#friendLogin').classList.add('hidden');$('#friendAccount').classList.remove('hidden');render();status(profile?'코드를 주고받아 연결해요.':'별명을 정하면 내 코드가 생겨요.');}
 catch(e){if(e.code==='sign_in_required'){$('#friendLogin').classList.remove('hidden');$('#friendAccount').classList.add('hidden');}status(e.message,true);}finally{loading=false;}
}
$('#friendsButton').addEventListener('click',()=>{$('#friendsDialog').showModal();showPane('self');refresh();});
$$('[data-friend-pane]').forEach(b=>b.addEventListener('click',()=>showPane(b.dataset.friendPane)));
$('#refreshFriends').addEventListener('click',refresh);
$('#profileForm').addEventListener('submit',async e=>{e.preventDefault();const b=$('#saveProfile');if(b.disabled)return;b.disabled=true;try{profile=(await api('profile',{method:'POST',body:JSON.stringify({nickname:$('#profileNickname').value.trim()})})).profile;render();status('이 코드를 친구에게 알려주세요.');}catch(err){status(err.message,true);}finally{b.disabled=false;}});
$('#copyFriendCode').addEventListener('click',async()=>{if(!profile)return;try{await navigator.clipboard.writeText(code(profile.code));status('코드를 복사했어요.');}catch{status('코드를 직접 선택해 복사해 주세요.');}});
$('#friendCodeForm').addEventListener('submit',async e=>{
 e.preventDefault();const b=$('#sendFriendRequest');if(b.disabled)return;b.disabled=true;
 try{const r=await api('friends/requests',{method:'POST',body:JSON.stringify({code:$('#friendCodeInput').value})});await refresh();showPane('list');status(r.request.status==='accepted'?'이미 연결된 친구예요.':r.request.direction==='incoming'?'받은 요청을 수락해 주세요.':'요청을 보냈어요.');$('#friendCodeInput').value='';}catch(err){status(err.message,true);}finally{b.disabled=false;}
});
$('#friendList').addEventListener('click',async e=>{
 const b=e.target.closest('[data-respond],[data-disconnect]');if(!b||b.disabled)return;const id=b.dataset.respond||b.dataset.disconnect;
 if(b.dataset.disconnect&&!confirm('이 연결 또는 요청을 취소할까요?'))return;b.disabled=true;
 try{if(b.dataset.respond)await api(`friends/${id}/respond`,{method:'POST',body:JSON.stringify({action:b.dataset.action})});else await api(`friends/${id}`,{method:'DELETE'});await refresh();status(b.dataset.action==='accept'?'친구와 연결됐어요.':'연결 상태를 변경했어요.');}catch(err){status(err.message,true);}finally{b.disabled=false;}
});
$('#previousFriend').addEventListener('click',()=>{index--;render();});$('#nextFriend').addEventListener('click',()=>{index++;render();});
