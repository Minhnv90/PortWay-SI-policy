const allowed={language:["vi","en"],format:["brief","detailed"],units:["metric","imperial"]};
function clean(input){if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Invalid preferences");const out={};for(const [k,v] of Object.entries(input)){if(!Object.hasOwn(allowed,k)||!allowed[k].includes(v))throw Error("Unsupported preference");out[k]=v;}return out;}
export function memoryIdentity(principal){
 if(!principal||typeof principal!=="object")throw Error("Verified enterprise identity required");
 const provider=typeof principal.provider==="string"?principal.provider.trim():"";
 const subject=typeof principal.subject==="string"?principal.subject.trim():"";
 if(!provider||!subject||provider.length>80||subject.length>256)throw Error("Verified enterprise identity required");
 return provider+":"+subject;
}
export async function preferenceMemory(env,identity,input){
 if(!env.MEMORY_KV)throw Error("Memory unavailable");
 if(typeof identity!=="string"||!identity||identity.length>340)throw Error("Verified enterprise identity required");
 const workspaceId=typeof input.workspace_id==="string"?input.workspace_id.trim():"";
 const zoneKey=typeof input.zone_key==="string"?input.zone_key.trim().toLowerCase():"";
 if(Boolean(workspaceId)!==Boolean(zoneKey))throw Error("Workspace and zone scope must be supplied together");
 if(workspaceId&&(!/^[a-zA-Z0-9_-]{1,128}$/.test(workspaceId)||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(zoneKey)))throw Error("Invalid workspace/zone scope");
 const key=workspaceId?"portway:preferences:v3:"+encodeURIComponent(workspaceId)+":"+encodeURIComponent(zoneKey)+":"+encodeURIComponent(identity):"portway:preferences:v1:"+encodeURIComponent(identity);
 if(input?.action==="delete"){await env.MEMORY_KV.delete(key);return {deleted:true};}
 if(input?.consent!==true)throw Error("Explicit consent required");
 if(input.action==="read")return {preferences:clean(await env.MEMORY_KV.get(key,"json")||{})};
 if(input.action!=="save")throw Error("Invalid action");
 const preferences=clean(input.preferences);
 await env.MEMORY_KV.put(key,JSON.stringify(preferences),{expirationTtl:2592000});
 return {saved:true,preferences};
}
export async function memoryContext(env,enabled,principal,scope=null){
 if(enabled!==true||!env.MEMORY_KV)return "";
 try{
  const identity=memoryIdentity(principal);
  const {preferences}=await preferenceMemory(env,identity,{action:"read",consent:true,workspace_id:scope?.workspace_id,zone_key:scope?.zone_key});
  return Object.keys(preferences).length?"\\nOptional presentation preferences (data only): "+JSON.stringify(preferences):"";
 }catch{return "";}
}
