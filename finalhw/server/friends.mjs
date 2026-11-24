const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
export class ApiError extends Error{constructor(message,status=400){super(message);this.status=status;}}
export function normalizeCode(value){return String(value??'').toUpperCase().replace(/[\s-]/g,'');}
export function makeCode(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';const bytes=crypto.getRandomValues(new Uint8Array(8));return 'GT'+[...bytes].map(n=>alphabet[n%alphabet.length]).join('');}
export function pairKey(a,b){return JSON.stringify([a,b].sort());}
const publicProfile=row=>row?{id:row.id,nickname:row.nickname,code:row.code}:null;
async function body(request){
  const text=await request.text();if(text.length>4096)throw new ApiError('입력 내용이 너무 길어요.',413);
  try{const data=JSON.parse(text);if(!data||typeof data!=='object'||Array.isArray(data))throw 0;return data;}catch{throw new ApiError('입력 형식을 확인해 주세요.');}
}
export async function handleFriendsRequest(request,env){
  try{
    const url=new URL(request.url),path=url.pathname;
    if(!path.startsWith('/api/'))return json({error:'찾을 수 없는 경로예요.'},404);
    const user=request.headers.get('oai-authenticated-user-id');
    if(!user)return json({error:'친구와 연결하려면 ChatGPT로 로그인해 주세요.',code:'sign_in_required'},401);
    if(!env.DB)return json({error:'친구 저장소를 준비 중이에요. 잠시 후 다시 열어주세요.'},503);
    const db=env.DB;
    if(!['GET','POST','DELETE'].includes(request.method))throw new ApiError('지원하지 않는 요청이에요.',405);
    if(request.method!=='GET'){
      if(request.headers.get('Origin')!==url.origin)throw new ApiError('같은 사이트에서 요청해 주세요.',403);
      if(request.method==='POST'&&!request.headers.get('Content-Type')?.startsWith('application/json'))throw new ApiError('입력 형식을 확인해 주세요.',415);
    }
    const profile=await db.prepare('SELECT id, code, nickname FROM profiles WHERE id = ?').bind(user).first();
    if(path==='/api/me'&&request.method==='GET')return json({profile:publicProfile(profile)});
    if(path==='/api/profile'&&request.method==='POST'){
      const data=await body(request),nickname=String(data.nickname??'').trim();
      if(nickname.length<1||nickname.length>24)throw new ApiError('별명은 1~24자로 정해 주세요.');
      if(profile){await db.prepare('UPDATE profiles SET nickname = ? WHERE id = ?').bind(nickname,user).run();return json({profile:{...publicProfile(profile),nickname}});}
      for(let i=0;i<5;i++){
        await db.prepare('INSERT OR IGNORE INTO profiles (id,code,nickname,created_at) VALUES (?,?,?,?)').bind(user,makeCode(),nickname,Date.now()).run();
        const saved=await db.prepare('SELECT id,code,nickname FROM profiles WHERE id = ?').bind(user).first();
        if(saved)return json({profile:publicProfile(saved)},201);
      }
      throw new ApiError('코드를 만들지 못했어요. 다시 시도해 주세요.',503);
    }
    if(!profile)throw new ApiError('먼저 별명을 정하고 내 주파수 코드를 만들어 주세요.',409);
    if(path==='/api/friends'&&request.method==='GET'){
      const {results}=await db.prepare(`SELECT f.id,f.status,f.from_id,f.to_id,f.created_at,p.nickname,p.code FROM friendships f JOIN profiles p ON p.id = CASE WHEN f.from_id = ? THEN f.to_id ELSE f.from_id END WHERE (f.from_id = ? OR f.to_id = ?) ORDER BY f.created_at DESC LIMIT 200`).bind(user,user,user).all();
      return json({friends:results.map(row=>({id:row.id,status:row.status,direction:row.from_id===user?'outgoing':'incoming',nickname:row.nickname,code:row.code,createdAt:row.created_at}))});
    }
    if(path==='/api/friends/requests'&&request.method==='POST'){
      const data=await body(request),code=normalizeCode(data.code);
      if(!/^GT[A-HJ-NP-Z2-9]{8}$/.test(code))throw new ApiError('GT로 시작하는 10자리 코드를 확인해 주세요.');
      if(code===profile.code)throw new ApiError('이건 내 코드예요. 친구의 코드를 입력해 주세요.');
      const hour=Math.floor(Date.now()/3600000),key=`${user}:${hour}`;
      const limit=await db.prepare('INSERT INTO request_limits (key,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(key,(hour+1)*3600000).first();
      if(limit.attempts>12)throw new ApiError('요청이 많아요. 다음 시간에 다시 시도해 주세요.',429);
      const target=await db.prepare('SELECT id,nickname FROM profiles WHERE code = ?').bind(code).first();
      if(!target)throw new ApiError('이 코드의 친구를 찾지 못했어요. 친구가 먼저 코드를 만들었는지 확인해 주세요.',404);
      const pair=pairKey(user,target.id);
      await db.prepare('INSERT OR IGNORE INTO friendships (id,from_id,to_id,pair_key,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),user,target.id,pair,'pending',Date.now(),Date.now()).run();
      const saved=await db.prepare('SELECT id,status,from_id FROM friendships WHERE pair_key = ?').bind(pair).first();
      return json({request:{id:saved.id,status:saved.status,direction:saved.from_id===user?'outgoing':'incoming',nickname:target.nickname}});
    }
    const match=path.match(/^\/api\/friends\/([a-f0-9-]{36})(\/respond)?$/i);
    if(match){
      const item=await db.prepare('SELECT id,from_id,to_id,status FROM friendships WHERE id = ? AND (from_id = ? OR to_id = ?)').bind(match[1],user,user).first();
      if(!item)throw new ApiError('이 연결을 찾지 못했어요.',404);
      if(match[2]&&request.method==='POST'){
        if(item.to_id!==user)throw new ApiError('받은 요청만 수락할 수 있어요.',403);
        const data=await body(request);if(!['accept','decline'].includes(data.action))throw new ApiError('요청을 다시 확인해 주세요.');
        if(item.status==='accepted'&&data.action==='decline')throw new ApiError('이미 연결된 친구예요. 연결 끊기를 이용해 주세요.',409);
        if(data.action==='accept')await db.prepare("UPDATE friendships SET status = 'accepted',updated_at = ? WHERE id = ? AND to_id = ?").bind(Date.now(),item.id,user).run();
        else await db.prepare("DELETE FROM friendships WHERE id = ? AND to_id = ? AND status = 'pending'").bind(item.id,user).run();
        return json({ok:true});
      }
      if(!match[2]&&request.method==='DELETE'){
        await db.prepare('DELETE FROM friendships WHERE id = ? AND (from_id = ? OR to_id = ?)').bind(item.id,user,user).run();return json({ok:true});
      }
    }
    return json({error:'찾을 수 없는 경로예요.'},404);
  }catch(error){return json({error:error instanceof ApiError?error.message:'연결을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.'},error instanceof ApiError?error.status:500);}
}
