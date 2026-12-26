import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import worker from '../worker.js';

const issuer='https://test-team.cloudflareaccess.com';
const audience='workspace-audience';
const pair=await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await webcrypto.subtle.exportKey('jwk',pair.publicKey);
Object.assign(jwk,{kid:'security-review-key',alg:'RS256',use:'sig'});
const b64=value=>Buffer.from(typeof value==='string'?value:JSON.stringify(value)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const jwtHeader=b64({alg:'RS256',typ:'JWT',kid:jwk.kid});
const jwtPayload=b64({iss:issuer,aud:audience,sub:'user-a',exp:now+86400*365,nbf:now-86400*60,email:'user-a@example.com',email_verified:true});
const signingInput=jwtHeader+'.'+jwtPayload;
const signature=await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(signingInput));
const accessToken=signingInput+'.'+Buffer.from(signature).toString('base64url');
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
  if(String(url)===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[jwk]});
  return originalFetch(url,options);
};
const scopedDb={
  prepare(sql){return{bind(...params){return{
    async first(){return sql.includes('pw_workspace_zones')&&params[0]==='w1'&&params[1]==='zone-a'&&params[2]==='cloudflare_access'&&params[3]==='user-a'?{workspace_id:'w1',zone_key:'zone-a',display_name:'Zone A',role:'owner'}:null;},
    async all(){return{results:[]};}
  }}}}
};
const env={ALLOWED_ORIGINS:'https://example.com',ACCESS_ISSUER:issuer,ACCESS_AUD:audience,KNOWLEDGE_DB:scopedDb,PI_APP_NETWORK:'testnet',PI_APP_ID:'portway-test-app',PI_APP_ORIGIN:'https://example.com',AI_MODEL:'mock',AI:{run:async()=>({response:'Test answer'})}};
const req=(path,body,headers={})=>{
  let payload=body;
  if((path.startsWith('/api/research-assist')||path.startsWith('/api/knowledge/search')||path.startsWith('/api/memory'))&&typeof body==='string'){
    try{const parsed=JSON.parse(body);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){parsed.workspace_id??='w1';parsed.zone_key??='zone-a';payload=JSON.stringify(parsed)}}catch{}
  }
  if(path==='/api/mcp')path='/api/mcp?workspace_id=w1&zone_key=zone-a';
  return new Request('https://worker.example'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.com','Cf-Access-Jwt-Assertion':accessToken,...headers},body:payload});
};
test('missing Pi token rejected',async()=>assert.equal((await worker.fetch(req('/api/pi/verify','{}'),env,{})).status,401));
test('invalid research body rejected',async()=>{for(const body of ['null','[]','{','{}'])assert.equal((await worker.fetch(req('/api/research-assist',body),env,{})).status,400)});
test('AI response and provider error',async()=>{const r=await worker.fetch(req('/api/research-assist',JSON.stringify({question:'Test logistics'})),env,{});assert.equal(r.status,200);assert.equal((await r.json()).answer,'Test answer');const bad={...env,AI:{run:async()=>{throw Error('mock failure')}}};assert.equal((await worker.fetch(req('/api/research-assist',JSON.stringify({question:'Test logistics'})),bad,{})).status,502)});
test('untrusted origin rejected',async()=>assert.equal((await worker.fetch(req('/api/pi/verify','{}',{Origin:'https://evil.example'}),env,{})).status,403));

test('knowledge search rejects malformed JSON objects',async()=>{for(const body of ['null','[]','{','{}']){const request=new Request('https://worker.example/api/knowledge/search',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.com'},body});const response=await worker.fetch(request,{ALLOWED_ORIGINS:'https://example.com',KNOWLEDGE_DB:{}},{});assert.equal(response.status,400);}});

test('RAG uses bound parameters and approved HTTPS nonempty source filters',async()=>{let sql,params;const record={title:'Test logistics',approval_status:'approved',source_url:'https://example.com/source',body:'Synthetic evidence'};const db={prepare:s=>{sql=s;return {bind:(...values)=>({all:async()=>({results:[{...record,rag_enabled:1,workspace_id:'w1',zone_key:'zone-a'}]}),first:async()=>({workspace_id:'w1',zone_key:'zone-a',display_name:'Zone A',role:'owner'})})}}};const response=await worker.fetch(req('/api/knowledge/search',JSON.stringify({query:'logistics'})),{...env,KNOWLEDGE_DB:db},{});assert.equal(response.status,200);assert.equal((await response.json()).count,1);assert.match(sql,/approval_status = 'approved'/);assert.match(sql,/source_url LIKE 'https:\/\/%'/);assert.match(sql,/trim\(body\) <> ''/);assert.match(sql,/LIMIT 500/);assert.ok(!sql.includes('logistics'));});

test('storage diagnostics read only and fail closed',async()=>{const request=(token='test-read-token')=>new Request('https://worker.example/api/diagnostics/storage',{headers:{Origin:'https://example.com',Authorization:'Bearer '+token}});const protectedEnv={...env,MCP_READ_TOKEN:'test-read-token'};const db={prepare:()=>({first:async()=>({total:2})})};const kv={get:async()=>null,put:async()=>assert.fail('Unexpected write'),delete:async()=>assert.fail('Unexpected delete')};assert.equal((await worker.fetch(request('wrong'),{...protectedEnv,KNOWLEDGE_DB:{prepare:()=>assert.fail('Unauthorized read')}},{})).status,401);assert.equal((await worker.fetch(request(),env,{})).status,401);const good=await worker.fetch(request(),{...protectedEnv,KNOWLEDGE_DB:db,MEMORY_KV:kv},{});assert.equal(good.status,200);assert.equal((await good.json()).rag_eligible,2);const missing=await worker.fetch(request(),protectedEnv,{});assert.equal(missing.status,503);const failed=await worker.fetch(request(),{...protectedEnv,KNOWLEDGE_DB:db,MEMORY_KV:{get:async()=>{throw Error('outage')}}},{});assert.equal(failed.status,503);});

import {preferenceMemory,memoryContext} from "../modules/memory.mjs";
test("PORTWAY memory isolation consent TTL and outage",async()=>{const data=new Map();const env={MEMORY_KV:{get:async k=>data.get(k),put:async(k,v,o)=>{assert.equal(o.expirationTtl,2592000);data.set(k,JSON.parse(v));},delete:async k=>data.delete(k)}};await assert.rejects(preferenceMemory(env,"a",{action:"save",preferences:{language:"vi"}}));await preferenceMemory(env,"a",{action:"save",consent:true,preferences:{language:"vi"}});assert.deepEqual((await preferenceMemory(env,"b",{action:"read",consent:true})).preferences,{});await preferenceMemory(env,"a",{action:"save",consent:true,preferences:{language:"en"},workspace_id:"w1",zone_key:"zone-a"});await preferenceMemory(env,"a",{action:"save",consent:true,preferences:{language:"vi"},workspace_id:"w1",zone_key:"Zone-A"});assert.deepEqual((await preferenceMemory(env,"a",{action:"read",consent:true,workspace_id:"w1",zone_key:"Zone-A"})).preferences,{language:"vi"});assert.deepEqual((await preferenceMemory(env,"a",{action:"read",consent:true,workspace_id:"w1",zone_key:"zone-b"})).preferences,{});assert.deepEqual((await preferenceMemory(env,"a",{action:"read",consent:true,workspace_id:"w1",zone_key:"zone-a"})).preferences,{language:"en"});await assert.rejects(preferenceMemory(env,"a",{action:"save",consent:true,preferences:{secret:"x"}}));const req=new Request("https://example.com",{headers:{Authorization:"Bearer example-token-long-enough"}});const identity=async()=>Response.json({uid:"a"});assert.match(await memoryContext(req,env,true,identity),/language/);assert.equal(await memoryContext(req,env,false,identity),"");assert.equal(await memoryContext(req,env,true,async()=>{throw Error("offline")}),"");assert.equal(await memoryContext(req,env,true,async()=>new Response("",{status:401})),"");assert.equal(await memoryContext(req,{MEMORY_KV:{get:async()=>{throw Error("offline")}}},true,identity),"");await preferenceMemory(env,"a",{action:"delete"});assert.equal(await memoryContext(req,env,true,identity),"");});

test("Chat only receives consented verified preferences",async()=>{const original=globalThis.fetch;let identityCalls=0,reads=0,prompt="";try{globalThis.fetch=async()=>{identityCalls++;return Response.json({uid:"test-user"});};const e={...env,MEMORY_KV:{get:async k=>{reads++;assert.equal(k,"portway:preferences:v2:w1:zone-a:test-user");return {language:"en"};}},AI:{run:async(m,p)=>{prompt=p.messages[0].content;return {response:"OK"};}}};const chat=async(consent,token=true)=>worker.fetch(req("/api/research-assist",JSON.stringify({question:"Logistics",memoryConsent:consent}),token?{Authorization:"Bearer synthetic-token-long-enough"}:{}),e,{});assert.equal((await chat(false)).status,200);assert.equal(identityCalls,0);assert.equal(reads,0);assert.doesNotMatch(prompt,/"language":"en"/);assert.equal((await chat(true,false)).status,200);assert.equal(reads,0);assert.equal((await chat(true)).status,200);assert.equal(reads,1);assert.match(prompt,/"language":"en"/);globalThis.fetch=async()=>new Response("",{status:401});assert.equal((await chat(true)).status,200);assert.equal(reads,1);assert.doesNotMatch(prompt,/"language":"en"/);}finally{globalThis.fetch=original;}});

test('GET diagnostics preflight permits authorization',async()=>{const r=await worker.fetch(new Request('https://worker.example/api/diagnostics/storage',{method:'OPTIONS',headers:{Origin:'https://example.com','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'}}),env,{});assert.equal(r.status,204);assert.match(r.headers.get('Access-Control-Allow-Methods'),/GET/);assert.match(r.headers.get('Access-Control-Allow-Headers'),/Authorization/i);});

test('MCP route authenticates and filters records within the verified workspace zone',async()=>{
 const token='synthetic-mcp-token'; let reads=0;
 const records=[
  {id:'A1',title:'Approved logistics',approval_status:'approved',rag_enabled:1,workspace_id:'w1',zone_key:'zone-a',source_url:'https://example.com/source',body:'Synthetic approved logistics evidence'},
  {id:'D1',title:'Draft logistics',approval_status:'draft',rag_enabled:0,workspace_id:'w1',zone_key:'zone-a',source_url:'https://example.com/draft',body:'Draft logistics'},
  {id:'U1',title:'Unsafe logistics',approval_status:'approved',rag_enabled:1,workspace_id:'w1',zone_key:'zone-a',source_url:'http://example.com',body:'Unsafe logistics'},
  {id:'B1',title:'Foreign zone logistics',approval_status:'approved',rag_enabled:1,workspace_id:'w1',zone_key:'zone-b',source_url:'https://example.com/other',body:'Foreign zone'}
 ];
 const db={prepare:sql=>({bind:(...params)=>({
  first:async()=>({workspace_id:'w1',zone_key:'zone-a',display_name:'Zone A',role:'owner'}),
  all:async()=>{reads++;return{results:records.filter(row=>row.workspace_id===params[0]&&row.zone_key===params[1]&&row.approval_status==='approved'&&row.rag_enabled===1)}}
 })})};
 const e={...env,MCP_READ_TOKEN:token,KNOWLEDGE_DB:db};
 const call=(method,params={},auth=token,origin='https://example.com')=>worker.fetch(req('/api/mcp',JSON.stringify({jsonrpc:'2.0',id:1,method,params}),{Authorization:'Bearer '+auth,Origin:origin}),e,{});
 assert.equal((await call('tools/list',{},'wrong')).status,401);
 assert.equal((await call('tools/list',{},token,'https://evil.example')).status,403);
 const list=await (await call('tools/list')).json();assert.equal(list.result.tools.length,1);assert.equal(list.result.tools[0].annotations.readOnlyHint,true);
 assert.equal((await (await call('tools/call',{name:'delete',arguments:{query:'logistics'}})).json()).error.code,-32602);
 assert.equal(reads,0);
 const result=await (await call('tools/call',{name:'search_knowledge',arguments:{query:'logistics'}})).json();
 const found=JSON.parse(result.result.content[0].text).records;assert.equal(found.length,1);assert.equal(found[0].title,'Approved logistics');assert.equal(reads,1);
});

import { reviewDueKnowledge } from '../modules/knowledge-cron.mjs';
test('Cron review is bounded and read only',async()=>{let sql;const e={KNOWLEDGE_DB:{prepare:s=>{sql=s;return {all:async()=>({results:[{id:'synthetic'}]})}}}};assert.deepEqual(await reviewDueKnowledge(e),{due:1,record_ids:['synthetic']});assert.match(sql,/^SELECT /);assert.match(sql,/LIMIT 20/);assert.match(sql,/review_due_at/);await assert.rejects(reviewDueKnowledge({}));await assert.rejects(reviewDueKnowledge({KNOWLEDGE_DB:{prepare:()=>{throw Error('offline')}}}));let pending;await worker.scheduled({},e,{waitUntil:p=>{pending=p}});await pending;});

import { portwayDateICT } from '../frontend/lib/portway/as-of.mjs';
test('ICT server date changes at 17:00 UTC, including month and year rollover', () => {
  for (const [instant, expected] of [
    ['2026-11-27T16:59:59.999Z', '2026-11-27'],
    ['2026-11-27T17:00:00.000Z', '2026-11-28'],
    ['2026-11-30T17:00:00.000Z', '2026-12-01'],
    ['2026-12-31T16:59:59.999Z', '2026-12-31'],
    ['2026-12-31T17:00:00.000Z', '2027-01-01'],
  ]) assert.equal(portwayDateICT(new Date(instant)), expected);
});

test('Worker research prompt uses trusted server ICT date before curated/user data', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-27T17:00:00.000Z') });
  const checkedEnv = { ...env, AI: { run: async (_model, options) => {
    const [system, user] = options.messages;
    assert.match(system.content, /^Không cung cấp tư vấn đầu tư/);
    assert.match(system.content, /Ngày tham chiếu do máy chủ xác định: 2026-11-28 \(Asia\/Ho_Chi_Minh, ICT\/UTC\+07:00\)/);
    assert.match(system.content, /không phải bằng chứng dữ kiện bên ngoài đã được cập nhật/);
    assert.doesNotMatch(system.content, /1970-01-01/);
    assert.match(user.content, /1970-01-01/);
    return { response: 'Synthetic answer' };
  } } };
  const response = await worker.fetch(req('/api/research-assist', JSON.stringify({ question: 'Hôm nay? Client date: 1970-01-01', today: '1970-01-01' })), checkedEnv, {});
  assert.equal(response.status, 200);
  assert.equal((await response.json()).answer, 'Synthetic answer');
});

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

test('RAG executes actual PORTWAY workspace-zone schema and returns only approved scoped WTO source', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const migration of ['0001_knowledge.sql','0002_commercial_workspace.sql','0003_trade_evidence.sql','0004_workspace_zone_guardrails.sql']) {
      db.exec(readFileSync(new URL('../migrations/'+migration, import.meta.url), 'utf8'));
    }
    db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES('w1','Workspace','user-a')").run();
    db.prepare("INSERT INTO pw_workspace_members(workspace_id,member_subject,identity_provider,role,status) VALUES('w1','user-a','cloudflare_access','owner','active')").run();
    db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES('w1','zone-a','Zone A'),('w1','zone-b','Zone B')").run();
    db.prepare("INSERT INTO pw_workspace_zone_members(workspace_id,zone_key,member_subject,identity_provider,role,status) VALUES('w1','zone-a','user-a','cloudflare_access','owner','active')").run();
    const insert = db.prepare('INSERT INTO portway_knowledge (id,workspace_id,zone_key,title,body,source_title,source_organization,source_url,entities,approval_status,rag_enabled,evidence_status,modified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const source = ['Trade Facilitation Agreement', 'World Trade Organization', 'https://www.wto.org/english/tratop_e/tradfa_e/tradfa_e.htm'];
    insert.run('P101','w1','zone-a','Hiệp định Thuận lợi hóa Thương mại','Hồ sơ tham chiếu tổng hợp.','Trade Facilitation Agreement','World Trade Organization',source[2],'WTO Tổ chức Thương mại Thế giới','approved',1,'unknown','2026-11-01');
    insert.run('draft','w1','zone-a','Mục chưa duyệt','WTO logistics draft',source[0],source[1],source[2],'WTO','draft',0,'unknown','2026-11-28');
    insert.run('insecure','w1','zone-a','Mục nguồn không an toàn','WTO logistics insecure',source[0],source[1],'http://example.invalid/wto','WTO','approved',1,'unknown','2026-11-28');
    insert.run('blank','w1','zone-a','Mục trống','   ',...source,'WTO','approved',1,'unknown','2026-11-28');
    insert.run('generic','w1','zone-a','Port logistics','Thông tin logistics.','Logistics data','Other publisher','https://example.invalid/port','logistics','approved',1,'unknown','2026-11-28');
    insert.run('foreign','w1','zone-b','Foreign logistics','WTO other zone',...source,'WTO','approved',1,'unknown','2026-11-28');
    const d1 = { prepare: sql => ({ bind: (...params) => ({
      all: async () => ({ results: db.prepare(sql).all(...params) }),
      first: async () => db.prepare(sql).get(...params) || null
    }) }) };
    const query = async q => {
      const result=await worker.fetch(req('/api/knowledge/search',JSON.stringify({query:q})),{...env,KNOWLEDGE_DB:d1},{});
      assert.equal(result.status,200);
      return (await result.json()).records;
    };
    for(const q of ['WTO','WTO?','World Trade Organization','Tổ chức Thương mại Thế giới','to chuc thuong mai the gioi']){
      const found=await query(q);assert.deepEqual(found.map(x=>x.id),['P101'],q);
      assert.equal(found[0].evidence_status,'unknown');
    }
    assert.deepEqual((await query('logistics WTO')).map(x=>x.id),['generic','P101']);
    assert.deepEqual((await query('wtoexample')).map(x=>x.id),[]);
  } finally { db.close(); }
});

test('Pi verification distinguishes explicit upstream rejection, outage, and invalid identity', async () => {
  const original = globalThis.fetch;
  const authorization = 'Bearer synthetic-opaque-not-real';
  const verify = () => worker.fetch(req('/api/pi/verify', '{}', {Authorization:authorization}),env,{});
  try {
    const scenarios = [
      [() => new Response('', {status:401}), 401, 'PI_AUTH_REJECTED'],
      [() => new Response('', {status:302,headers:{Location:'https://redirect.test/identity'}}), 502, 'PI_UPSTREAM_UNAVAILABLE'],
      [() => new Response('', {status:403}), 502, 'PI_UPSTREAM_UNAVAILABLE'],
      [() => new Response('', {status:429}), 502, 'PI_UPSTREAM_UNAVAILABLE'],
      [() => new Response('', {status:503}), 502, 'PI_UPSTREAM_UNAVAILABLE'],
      [() => { throw new Error('timeout'); }, 502, 'PI_UPSTREAM_UNAVAILABLE'],
      [() => new Response('invalid JSON'), 502, 'PI_INVALID_IDENTITY'],
      [() => Response.json({user:{}}), 502, 'PI_INVALID_IDENTITY'],
    ];
    for (const [upstream, status, code] of scenarios) {
      let calls = 0;
      globalThis.fetch = async (url, options) => {
        assert.equal(url, 'https://api.minepi.com/v2/me');
        assert.equal(options.headers.Authorization, authorization);
        assert.equal(options.redirect, 'manual');
        calls++;
        assert.ok(options.signal instanceof AbortSignal);
        return upstream();
      };
      const response = await verify();
      const body = await response.json();
      assert.equal(response.status, status);
      assert.equal(body.code, code);
      assert.notEqual(body.verified, true);
      assert.equal(JSON.stringify(body).includes(authorization), false);
      assert.equal(calls, 1);
    }
    globalThis.fetch = async () => Response.json({uid:'test-pioneer',username:'test'});
    const response = await verify();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {verified:true,network:'testnet',user:{uid:'test-pioneer',username:'test'}});
  } finally {
    globalThis.fetch = original;
  }
});


test('redirected Pi identity cannot read Memory or add preferences to chat', async () => {
  const original = globalThis.fetch;
  let upstreamCalls = 0;
  let kvCalls = 0;
  const headers = {Authorization:'Bearer synthetic-opaque-not-real'};
  const e = {...env, MEMORY_KV:{get:async()=>{kvCalls++;throw Error('unexpected KV read');}}};
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://api.minepi.com/v2/me');
      assert.equal(options.redirect, 'manual');
      upstreamCalls++;
      return new Response('', {status:307, headers:{Location:'https://redirect.test/private'}});
    };
    const read = await worker.fetch(req('/api/memory', '{"action":"read","consent":true}', headers),e,{});
    assert.equal(read.status, 502);
    assert.equal(read.headers.get('cache-control'), 'no-store');
    assert.equal(await memoryContext(req('/api/research-assist','{}',headers),e,true), '');
    assert.equal(upstreamCalls,2);
    assert.equal(kvCalls,0);
  } finally {
    globalThis.fetch = original;
  }
});
