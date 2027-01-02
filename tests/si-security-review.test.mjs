import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import worker from '../worker.js';

const ACCESS_ISSUER = 'https://portway-test.cloudflareaccess.com';
const ACCESS_AUD = 'portway-test-audience';
const accessPair = await webcrypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' },
  true, ['sign', 'verify']
);
const accessJwk = await webcrypto.subtle.exportKey('jwk', accessPair.publicKey);
Object.assign(accessJwk, { kid: 'portway-test-key', alg: 'RS256', use: 'sig' });
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwtHeader = b64({ alg: 'RS256', typ: 'JWT', kid: 'portway-test-key' });
const jwtClaims = b64({ iss: ACCESS_ISSUER, aud: ACCESS_AUD, sub: 'test-workspace-owner', exp: 4102444800, nbf: 0 });
const jwtInput = jwtHeader + '.' + jwtClaims;
const accessSignature = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', accessPair.privateKey, new TextEncoder().encode(jwtInput));
const ACCESS_TOKEN = jwtInput + '.' + Buffer.from(accessSignature).toString('base64url');
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) === ACCESS_ISSUER + '/cdn-cgi/access/certs') return Response.json({ keys: [accessJwk] });
  return originalFetch(url, options);
};
function workspaceDb(db = null) {
  return {
    prepare(sql) {
      if (sql.includes('pw_workspace_members')) {
        return { bind(workspaceId) { return { first: async () => workspaceId === 'workspace-test' ? ({ workspace_id: 'workspace-test', display_name: 'Test Workspace', role: 'owner' }) : null }; } };
      }
      if (db?.prepare) return db.prepare(sql);
      return { bind() { return { all: async () => ({ results: [] }), first: async () => null }; } };
    }
  };
}
const env={
  ALLOWED_ORIGINS:'https://example.com',
  ACCESS_ISSUER,
  ACCESS_AUD,
  KNOWLEDGE_DB:workspaceDb(),
  AI_MODEL:'mock',
  AI:{run:async()=>({response:'Test answer'})}
};
const req=(path,body,headers={})=>{
  let finalBody=body;
  if ((path==='/api/research-assist'||path==='/api/knowledge/search') && typeof body==='string') {
    try { const parsed=JSON.parse(body); if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)) finalBody=JSON.stringify({...parsed,workspace_id:parsed.workspace_id||'workspace-test'}); } catch {}
  }
  return new Request('https://worker.example'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.com','Cf-Access-Jwt-Assertion':ACCESS_TOKEN,...headers},body:finalBody});
};
test('missing Pi token rejected',async()=>assert.equal((await worker.fetch(req('/api/pi/verify','{}'),env,{})).status,401));
test('invalid research body rejected',async()=>{for(const body of ['null','[]','{','{}'])assert.equal((await worker.fetch(req('/api/research-assist',body),env,{})).status,400)});
test('AI response and provider error',async()=>{const r=await worker.fetch(req('/api/research-assist',JSON.stringify({question:'Test logistics'})),env,{});assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).answer,'Test answer');const bad={...env,AI:{run:async()=>{throw Error('mock failure')}}};assert.equal((await worker.fetch(req('/api/research-assist',JSON.stringify({question:'Test logistics'})),bad,{})).status,502)});
test('untrusted origin rejected',async()=>assert.equal((await worker.fetch(req('/api/pi/verify','{}',{Origin:'https://evil.example'}),env,{})).status,403));

test('knowledge search rejects malformed JSON objects',async()=>{for(const body of ['null','[]','{','{}']){const request=new Request('https://worker.example/api/knowledge/search',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.com'},body});const response=await worker.fetch(request,{ALLOWED_ORIGINS:'https://example.com',KNOWLEDGE_DB:{}},{});assert.equal(response.status,400);}});

test('RAG uses bound parameters and approved HTTPS nonempty source filters',async()=>{let sql,params;const record={title:'Test logistics',approval_status:'approved',source_url:'https://example.com/source',body:'Synthetic evidence'};const db={prepare:s=>{sql=s;return {all:async()=>({results:[record]})}}};const response=await worker.fetch(req('/api/knowledge/search',JSON.stringify({query:'logistics'})),{...env,KNOWLEDGE_DB:workspaceDb(db)},{});assert.equal(response.status,200,await response.clone().text());assert.equal((await response.json()).count,1);assert.match(sql,/approval_status = 'approved'/);assert.match(sql,/source_url LIKE 'https:\/\/%'/);assert.match(sql,/trim\(body\) <> ''/);assert.match(sql,/LIMIT 500/);assert.ok(!sql.includes('logistics'));});

test('storage diagnostics read only and fail closed',async()=>{const request=(token='test-read-token')=>new Request('https://worker.example/api/diagnostics/storage',{headers:{Origin:'https://example.com',Authorization:'Bearer '+token}});const protectedEnv={...env,MCP_READ_TOKEN:'test-read-token'};const db={prepare:()=>({first:async()=>({total:2})})};const kv={get:async()=>null,put:async()=>assert.fail('Unexpected write'),delete:async()=>assert.fail('Unexpected delete')};assert.equal((await worker.fetch(request('wrong'),{...protectedEnv,KNOWLEDGE_DB:{prepare:()=>assert.fail('Unauthorized read')}},{})).status,401);assert.equal((await worker.fetch(request(),env,{})).status,401);const good=await worker.fetch(request(),{...protectedEnv,KNOWLEDGE_DB:db,MEMORY_KV:kv},{});assert.equal(good.status,200);assert.equal((await good.json()).rag_eligible,2);const missing=await worker.fetch(request(),protectedEnv,{});assert.equal(missing.status,503);const failed=await worker.fetch(request(),{...protectedEnv,KNOWLEDGE_DB:db,MEMORY_KV:{get:async()=>{throw Error('outage')}}},{});assert.equal(failed.status,503);});

import {preferenceMemory,memoryContext} from "../modules/memory.mjs";
test("PORTWAY memory isolation consent TTL and outage",async()=>{const data=new Map();const env={MEMORY_KV:{get:async k=>data.get(k),put:async(k,v,o)=>{assert.equal(o.expirationTtl,2592000);data.set(k,JSON.parse(v));},delete:async k=>data.delete(k)}};await assert.rejects(preferenceMemory(env,"a",{action:"save",preferences:{language:"vi"}}));await preferenceMemory(env,"a",{action:"save",consent:true,preferences:{language:"vi"}});assert.deepEqual((await preferenceMemory(env,"b",{action:"read",consent:true})).preferences,{});await assert.rejects(preferenceMemory(env,"a",{action:"save",consent:true,preferences:{secret:"x"}}));const req=new Request("https://example.com",{headers:{Authorization:"Bearer example-token-long-enough"}});const identity=async()=>Response.json({uid:"a"});assert.match(await memoryContext(req,env,true,identity),/language/);assert.equal(await memoryContext(req,env,false,identity),"");assert.equal(await memoryContext(req,env,true,async()=>{throw Error("offline")}),"");assert.equal(await memoryContext(req,env,true,async()=>new Response("",{status:401})),"");assert.equal(await memoryContext(req,{MEMORY_KV:{get:async()=>{throw Error("offline")}}},true,identity),"");await preferenceMemory(env,"a",{action:"delete"});assert.equal(await memoryContext(req,env,true,identity),"");});

test("Chat only receives consented verified preferences",async()=>{const original=globalThis.fetch;let identityCalls=0,reads=0,prompt="";try{globalThis.fetch=async(url,options)=>{if(String(url)===ACCESS_ISSUER+"/cdn-cgi/access/certs")return Response.json({keys:[accessJwk]});identityCalls++;return Response.json({uid:"test-user"});};const e={...env,MEMORY_KV:{get:async k=>{reads++;assert.equal(k,"portway:preferences:v1:test-user");return {language:"en"};}},AI:{run:async(m,p)=>{prompt=p.messages[0].content;return {response:"OK"};}}};const chat=async(consent,token=true)=>worker.fetch(req("/api/research-assist",JSON.stringify({question:"Logistics",memoryConsent:consent}),token?{Authorization:"Bearer synthetic-token-long-enough"}:{}),e,{});{const r=await chat(false);assert.equal(r.status,200,await r.clone().text());}assert.equal(identityCalls,0);assert.equal(reads,0);assert.doesNotMatch(prompt,/"language":"en"/);assert.equal((await chat(true,false)).status,200);assert.equal(reads,0);assert.equal((await chat(true)).status,200);assert.equal(reads,1);assert.match(prompt,/"language":"en"/);globalThis.fetch=async(url,options)=>String(url)===ACCESS_ISSUER+"/cdn-cgi/access/certs"?Response.json({keys:[accessJwk]}):new Response("",{status:401});assert.equal((await chat(true)).status,200);assert.equal(reads,1);assert.doesNotMatch(prompt,/"language":"en"/);}finally{globalThis.fetch=original;}});

test('GET diagnostics preflight permits authorization',async()=>{const r=await worker.fetch(new Request('https://worker.example/api/diagnostics/storage',{method:'OPTIONS',headers:{Origin:'https://example.com','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'}}),env,{});assert.equal(r.status,204);assert.match(r.headers.get('Access-Control-Allow-Methods'),/GET/);assert.match(r.headers.get('Access-Control-Allow-Headers'),/Authorization/i);});

test('MCP route authenticates, filters records and rejects mutation',async()=>{
 const token='synthetic-mcp-token'; let reads=0;
 const e={...env,MCP_READ_TOKEN:token,KNOWLEDGE_DB:{prepare:()=>{reads++;return {all:async()=>({results:[{id:'A1',title:'Approved logistics',approval_status:'approved',source_url:'https://example.com/source',body:'Synthetic approved logistics evidence'},{id:'D1',title:'Draft logistics',approval_status:'draft',source_url:'https://example.com/draft',body:'Draft logistics'},{id:'U1',title:'Unsafe logistics',approval_status:'approved',source_url:'http://example.com',body:'Unsafe logistics'}]})}}}};
 const call=(method,params={},auth=token,origin='https://example.com')=>worker.fetch(req('/api/mcp',JSON.stringify({jsonrpc:'2.0',id:1,method,params}),{Authorization:'Bearer '+auth,Origin:origin}),e,{});
 assert.equal((await call('tools/list',{},'wrong')).status,401);
 assert.equal((await call('tools/list',{},token,'https://evil.example')).status,403);
 const list=await (await call('tools/list')).json();assert.equal(list.result.tools.length,1);assert.equal(list.result.tools[0].annotations.readOnlyHint,true);
 assert.equal((await (await call('tools/call',{name:'delete',arguments:{query:'logistics'}})).json()).error.code,-32602);
 assert.equal(reads,0);
 const result=await (await call('tools/call',{name:'search_knowledge',arguments:{query:'logistics'}})).json();
 const records=JSON.parse(result.result.content[0].text).records;assert.equal(records.length,1);assert.equal(records[0].title,'Approved logistics');assert.equal(reads,1);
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
    assert.match(system.content, /^Ngày tham chiếu do máy chủ xác định: 2026-11-28 \(Asia\/Ho_Chi_Minh, ICT\/UTC\+07:00\)/);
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

test('RAG executes actual staging schema and returns approved WTO source for its acronym and names', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../migrations/0001_knowledge.sql', import.meta.url), 'utf8'));
    const insert = db.prepare('INSERT INTO portway_knowledge (id, title, body, source_title, source_organization, source_url, approval_status, evidence_status, modified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const source = ['Trade Facilitation Agreement', 'World Trade Organization', 'https://www.wto.org/english/tratop_e/tradfa_e/tradfa_e.htm'];
    insert.run('P101', 'Hiệp định Thuận lợi hóa Thương mại', 'Hồ sơ tham chiếu tổng hợp.', ...source, 'approved', 'unknown', '2026-11-01');
    insert.run('draft', 'Mục chưa duyệt', 'WTO logistics draft', ...source, 'draft', 'unknown', '2026-11-28');
    insert.run('insecure', 'Mục nguồn không an toàn', 'WTO logistics insecure', source[0], source[1], 'http://example.invalid/wto', 'approved', 'unknown', '2026-11-28');
    insert.run('blank', 'Mục trống', '   ', ...source, 'approved', 'unknown', '2026-11-28');
    insert.run('generic', 'Port logistics', 'Thông tin logistics.', 'Logistics data', 'Other publisher', 'https://example.invalid/port', 'approved', 'unknown', '2026-11-28');
    const d1 = { prepare: sql => ({ all: async () => ({ results: db.prepare(sql).all() }) }) };
    const query = async (q) => {
      const result = await worker.fetch(req('/api/knowledge/search', JSON.stringify({ query: q })), {...env,KNOWLEDGE_DB:workspaceDb(d1)}, {});
      assert.equal(result.status, 200);
      return (await result.json()).records;
    };
    for (const q of ['WTO', 'WTO?', 'World Trade Organization', 'Tổ chức Thương mại Thế giới', 'to chuc thuong mai the gioi']) {
      const records = await query(q);
      assert.deepEqual(records.map(x => x.id), ['P101'], q);
      assert.equal(records[0].evidence_status, 'unknown');
      assert.equal(records[0].last_checked_at, '');
    }
    assert.deepEqual((await query('logistics WTO')).map(x => x.id), ['generic', 'P101']);
    assert.deepEqual((await query('wtoexample')).map(x => x.id), []);
  } finally {
    db.close();
  }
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
    assert.deepEqual(await response.json(), {verified:true,user:{uid:'test-pioneer',username:'test'}});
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

test("knowledge search denies a different workspace before knowledge retrieval", async () => {
  let retrievals = 0;
  const db = workspaceDb({ prepare() { retrievals++; return { all: async () => ({ results: [] }) }; } });
  const response = await worker.fetch(req("/api/knowledge/search", JSON.stringify({ query: "logistics", workspace_id: "victim-workspace" })), { ...env, KNOWLEDGE_DB: db }, {});
  assert.equal(response.status, 403);
  assert.equal(retrievals, 0);
});

test("research assist denies a different workspace before AI or Memory", async () => {
  let aiCalls = 0;
  let memoryCalls = 0;
  const db = workspaceDb();
  const isolated = { ...env, KNOWLEDGE_DB: db, MEMORY_KV: { async get() { memoryCalls++; return null; } }, AI: { async run() { aiCalls++; return { response: "must not run" }; } } };
  const response = await worker.fetch(req("/api/research-assist", JSON.stringify({ question: "logistics", workspace_id: "victim-workspace", memoryConsent: true })), isolated, {});
  assert.equal(response.status, 403);
  assert.equal(aiCalls, 0);
  assert.equal(memoryCalls, 0);
});
