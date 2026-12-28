import { DurableObject } from "cloudflare:workers";
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
export async function workoutAPI(req,env){
  const url=new URL(req.url);
  if(url.pathname!=="/api/workout/sync")return reply({error:"Not found"},404);
  if(!["GET","PUT"].includes(req.method))return reply({error:"Method not allowed"},405);
  const token=(req.headers.get("authorization")||"").match(/^Bearer ([a-f0-9]{64})$/);
  if(!token)return reply({error:"A valid sync key is required"},401);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token[1]));
  const id=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  if(!env.WORKOUTS)return reply({error:"Database unavailable"},503);
  const stub=env.WORKOUTS.get(env.WORKOUTS.idFromName(id));
  return stub.fetch(req);
}
function valid(d){
  const str=(v,n)=>typeof v==="string"&&v.length<=n;
  const num=(v,min,max)=>v!==null&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=min&&Number(v)<=max;
  const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v);
  return d&&typeof d==="object"&&d.plans&&["A","B","C"].every(k=>Array.isArray(d.plans[k])&&d.plans[k].length<=50&&d.plans[k].every(e=>Array.isArray(e)&&e.length>=4&&e.length<=5&&str(e[0],150)&&str(e[1],150)&&Number.isInteger(e[2])&&e[2]>=1&&e[2]<=20&&str(e[3],50)&&(e[4]==null||e[4]===""||num(e[4],0,10000))))&&Array.isArray(d.logs)&&d.logs.length<=5000&&d.logs.every(l=>l&&Number.isSafeInteger(l.id)&&date(l.date)&&["A","B","C"].includes(l.kind)&&Array.isArray(l.exercises)&&l.exercises.length<=50&&l.exercises.every(e=>e&&str(e.name,150)&&Array.isArray(e.sets)&&e.sets.length<=20&&e.sets.every(s=>s&&num(s.kg,0,10000)&&num(s.reps,1,10000)&&Number.isInteger(Number(s.reps))))&&(l.notes==null||str(l.notes,5000))&&(l.cindy==null||l.cindy===""||num(l.cindy,0,10000)))&&Array.isArray(d.weights)&&d.weights.length<=5000&&d.weights.every(w=>w&&date(w.date)&&num(w.kg,1,1000));
}
export class Workouts extends DurableObject{
  async fetch(req){
    if(req.method==="GET"){
      const rec=await this.ctx.storage.get("record");
      return rec?reply(rec):reply({revision:0,data:null});
    }
    try{
      if(Number(req.headers.get("content-length")||0)>1000000)return reply({error:"Backup too large"},413);
      const reader=req.body?.getReader();if(!reader)return reply({error:"Missing data"},400);
      let chunks=[],length=0;while(true){const {value,done}=await reader.read();if(done)break;length+=value.byteLength;if(length>1000000){await reader.cancel();return reply({error:"Backup too large"},413)}chunks.push(value)}
      const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
      const b=JSON.parse(new TextDecoder().decode(bytes));
      if(!Number.isSafeInteger(b.revision)||b.revision<0||!valid(b.data))return reply({error:"Invalid workout backup"},400);
      const result=await this.ctx.storage.transaction(async tx=>{
        const old=await tx.get("record");const revision=old?.revision||0;
        if(b.revision!==revision)return {conflict:true,revision};
        const rec={revision:revision+1,data:{plans:b.data.plans,logs:b.data.logs,weights:b.data.weights},updated:new Date().toISOString()};
        await tx.put("record",rec);return {revision:rec.revision,updated:rec.updated};
      });
      return reply(result,result.conflict?409:200);
    }catch{return reply({error:"Unable to save workout"},400)}
  }
}
