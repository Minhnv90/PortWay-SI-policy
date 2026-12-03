import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { handleRfq } from "../modules/rfq-api.mjs";

const env={ACCESS_ISSUER:"https://rfq-test.cloudflareaccess.com",ACCESS_AUD:"rfq-audience"};
const pair=await webcrypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const jwk=await webcrypto.subtle.exportKey("jwk",pair.publicKey);
Object.assign(jwk,{kid:"rfq-test-key",alg:"RS256",use:"sig"});
const b64=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
async function token(subject="rfq-user"){const now=Math.floor(Date.now()/1000);const h=b64({alg:"RS256",typ:"JWT",kid:jwk.kid});const p=b64({iss:env.ACCESS_ISSUER,aud:env.ACCESS_AUD,sub:subject,exp:now+300,nbf:now-5});const data=h+"."+p;const sig=await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5",pair.privateKey,new TextEncoder().encode(data));return data+"."+Buffer.from(sig).toString("base64url");}
async function signed(fn){const original=globalThis.fetch;globalThis.fetch=async()=>Response.json({keys:[jwk]});try{return await fn();}finally{globalThis.fetch=original;}}
function db({member=true,role="owner",org=true,rfq=true}={}){const calls=[];return {calls,prepare(sql){return{bind(...params){assert.equal((sql.match(/\\?/g)||[]).length,params.length,"SQL placeholder/bind count mismatch");calls.push({sql,params});return{async first(){if(sql.includes("FROM pw_workspace_members"))return member&&params[0]==="workspace-a"?{workspace_id:"workspace-a",display_name:"A",role}:null;if(sql.includes("FROM pw_organizations"))return org&&params[0]==="workspace-a"&&params[1]==="org-a"?{id:"org-a"}:null;if(sql.includes("FROM pw_rfqs"))return rfq&&params[0]==="workspace-a"&&params[1]==="rfq-a"?{id:"rfq-a",reference_code:"RFQ-A",status:"draft"}:null;return null;},async all(){if(sql.includes("FROM pw_rfqs"))return{results:[{id:"rfq-a",status:"draft"}]};if(sql.includes("FROM pw_quotes"))return{results:[]};return{results:[]};},async run(){return{success:true};}};}}},async batch(stmts){calls.push({batch:stmts.length});return stmts.map(()=>({success:true}));}};}
const hdr=t=>({Origin:"https://example.test",...(t?{"Cf-Access-Jwt-Assertion":t}:{})});
const req=(path,method,t,body)=>new Request("https://worker.example"+path,{method,headers:{...hdr(t),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
const call=(r,d)=>handleRfq(r,{...env,KNOWLEDGE_DB:d},new URL(r.url),{});

test("RFQ routes require a verified Cloudflare Access identity",async()=>signed(async()=>{const d=db();const r=await call(req("/api/rfqs?workspace_id=workspace-a","GET",null),d);assert.equal(r.status,401);assert.equal(d.calls.length,0);}));
test("RFQ creation is workspace-scoped and writes items plus audit atomically",async()=>signed(async()=>{const d=db({role:"sales"});const r=await call(req("/api/rfqs","POST",await token(),{workspace_id:"workspace-a",title:"Cái Mép to Dubai",origin:"Cái Mép",destination:"Jebel Ali",items:[{service_category:"sea freight",quantity:1,quantity_unit:"container"}]}),d);assert.equal(r.status,201);assert.equal((await r.json()).rfq.status,"draft");assert.equal(d.calls.at(-1).batch,3);}));
test("viewer may read RFQs but cannot create them",async()=>signed(async()=>{const d=db({role:"viewer"});const read=await call(req("/api/rfqs?workspace_id=workspace-a","GET",await token()),d);assert.equal(read.status,200);const write=await call(req("/api/rfqs","POST",await token(),{workspace_id:"workspace-a",title:"X",origin:"A",destination:"B",items:[{service_category:"road"}]}),d);assert.equal(write.status,403);}));
test("RFQ cannot be accessed from a different workspace",async()=>signed(async()=>{const d=db();const r=await call(req("/api/rfqs/rfq-a?workspace_id=workspace-b","GET",await token()),d);assert.equal(r.status,403);}));
test("only owner/admin can approve; approval never dispatches externally",async()=>signed(async()=>{const d=db({role:"sales"});const r=await call(req("/api/rfqs/rfq-a/approve","POST",await token(),{workspace_id:"workspace-a"}),d);assert.equal(r.status,403);const owner=db();const ok=await call(req("/api/rfqs/rfq-a/approve","POST",await token(),{workspace_id:"workspace-a"}),owner);assert.equal(ok.status,200);assert.equal((await ok.json()).status,"approved_to_send");}));
test("quote creation rejects provider organizations from another workspace",async()=>signed(async()=>{const d=db({org:false});const r=await call(req("/api/rfqs/rfq-a/quotes","POST",await token(),{workspace_id:"workspace-a",provider_organization_id:"org-b",currency:"USD",total_amount:100}),d);assert.equal(r.status,404);}));
test("RFQ input rejects missing items and unsupported methods",async()=>signed(async()=>{const d=db();const r=await call(req("/api/rfqs","POST",await token(),{workspace_id:"workspace-a",title:"X",origin:"A",destination:"B",items:[]}),d);assert.equal(r.status,400);const del=await call(new Request("https://worker.example/api/rfqs",{method:"DELETE"}),d);assert.equal(del.status,405);}));

test("quote intake records a provider quote and audit event without dispatch",async()=>signed(async()=>{
  const d=db();
  const r=await call(req("/api/rfqs/rfq-a/quotes","POST",await token(),{
    workspace_id:"workspace-a",provider_name:"Carrier Example",currency:"USD",subtotal:1200,tax_amount:0,total_amount:1200,transit_days_min:18,transit_days_max:22
  }),d);
  assert.equal(r.status,201);
  const result=await r.json();
  assert.equal(result.quote.status,"received");
  assert.equal(result.quote.total_amount,1200);
  assert.equal(d.calls.at(-1).batch,2);
}));
