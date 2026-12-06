const COOKIE_NAME="__Host-jon2_owner", SESSION_SECONDS=8*60*60;
const LOGIN_WINDOW_MS=15*60*1000, LOGIN_MAX_ATTEMPTS=5;
function json(status,body,extra={}){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",...extra}})}
function b64url(bytes){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")}
function decode(s){s=s.replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(s+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))}
function equal(a,b){const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);let d=x.length^y.length;for(let i=0;i<Math.max(x.length,y.length);i++)d|=(x[i]||0)^(y[i]||0);return d===0}
async function key(secret){return crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"])}
export function jsonError(status,error){return json(status,{error})}
export function hasOwnerSecrets(e){return typeof e.JON2_OWNER_PASSWORD==="string"&&e.JON2_OWNER_PASSWORD.length>=16&&typeof e.JON2_SESSION_SECRET==="string"&&e.JON2_SESSION_SECRET.length>=32}
export function hasValidOrigin(r){const o=r.headers.get("Origin");if(!o)return false;try{return new URL(o).origin===new URL(r.url).origin}catch{return false}}
function cookie(r){const c=(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE_NAME+"="));return c?c.slice(COOKIE_NAME.length+1):""}
export async function createOwnerCookie(e){const now=Math.floor(Date.now()/1000),p=b64url(new TextEncoder().encode(JSON.stringify({v:1,iat:now,exp:now+SESSION_SECONDS}))),k=await key(e.JON2_SESSION_SECRET),sig=new Uint8Array(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(p)));return COOKIE_NAME+"="+p+"."+b64url(sig)+"; Path=/; Max-Age="+SESSION_SECONDS+"; HttpOnly; Secure; SameSite=Strict"}
export function clearOwnerCookie(){return COOKIE_NAME+"=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict"}
export async function validateOwnerSession(r,e){if(!hasOwnerSecrets(e))return false;const t=cookie(r);if(!t||t.length>2048)return false;const a=t.split(".");if(a.length!==2)return false;try{const k=await key(e.JON2_SESSION_SECRET);if(!await crypto.subtle.verify("HMAC",k,decode(a[1]),new TextEncoder().encode(a[0])))return false;const p=JSON.parse(new TextDecoder().decode(decode(a[0]))),n=Math.floor(Date.now()/1000);return p.v===1&&Number.isInteger(p.iat)&&Number.isInteger(p.exp)&&p.iat<=n+60&&p.exp>n&&p.exp-p.iat===SESSION_SECONDS}catch{return false}}
/** Preview-specific D1 binding takes precedence; Production keeps its existing binding. */
export function loginLimitsDb(env) {
  return env.JON2_LOGIN_LIMITS_PREVIEW ?? env.JON2_LOGIN_LIMITS;
}

async function consumeLoginAttempt(request,env){
 const db=loginLimitsDb(env),ip=request.headers.get("CF-Connecting-IP");
 if(!db||typeof db.prepare!=="function"||!ip||ip.length>128)throw new Error("login_rate_limiter_unavailable");
 const now=Date.now(),windowStart=Math.floor(now/LOGIN_WINDOW_MS)*LOGIN_WINDOW_MS;
 const hmacKey=await key(env.JON2_SESSION_SECRET);
 const digest=new Uint8Array(await crypto.subtle.sign("HMAC",hmacKey,new TextEncoder().encode("jon2-owner-login:"+ip+":"+windowStart)));
 const bucket=Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
 await db.prepare("DELETE FROM jon2_owner_login_rate_limits WHERE expires_at < ?").bind(now-24*60*60*1000).run();
 const row=await db.prepare("INSERT INTO jon2_owner_login_rate_limits (bucket_key, window_start, attempts, expires_at) VALUES (?, ?, 1, ?) ON CONFLICT(bucket_key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts").bind(bucket,windowStart,windowStart+LOGIN_WINDOW_MS).first();
 if(!row||!Number.isInteger(row.attempts))throw new Error("login_rate_limiter_unavailable");
 return {allowed:row.attempts<=LOGIN_MAX_ATTEMPTS,retryAfter:Math.max(1,Math.ceil((windowStart+LOGIN_WINDOW_MS-now)/1000))};
}
export async function onRequestPost({request,env}){
 if(!hasOwnerSecrets(env))return json(503,{error:"Owner sign-in is not configured."});
 if(!hasValidOrigin(request))return json(403,{error:"Invalid request origin."});
 if(!(request.headers.get("Content-Type")||"").toLowerCase().includes("application/json"))return json(415,{error:"JSON required."});
 let body;try{const raw=await request.text();if(raw.length>2048)return json(413,{error:"Request too large."});body=JSON.parse(raw)}catch{return json(400,{error:"Invalid request."})}
 let limit;try{limit=await consumeLoginAttempt(request,env)}catch{return json(503,{error:"Secure login protection is unavailable."})}
 if(!limit.allowed)return json(429,{error:"Too many login attempts. Try again later."},{"Retry-After":String(limit.retryAfter)});
 if(typeof body?.password!=="string"||body.password.length>1024||!equal(body.password,env.JON2_OWNER_PASSWORD))return json(401,{error:"Invalid owner password."});
 return json(200,{authenticated:true,expires_in:SESSION_SECONDS},{"Set-Cookie":await createOwnerCookie(env)});
}
