import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewDueKnowledge } from "../modules/knowledge-cron.mjs";
import worker from "../worker.js";

test("scheduled knowledge review monitor is read-only, bounded, approved HTTPS with body", async () => {
  let sql;
  const env = { KNOWLEDGE_DB: { prepare: query => {
    sql = query;
    return { all: async () => ({ results: [{ id: "synthetic-1" }, { id: "synthetic-2" }] }) };
  } } };
  assert.deepEqual(await reviewDueKnowledge(env), { due: 2, record_ids: ["synthetic-1", "synthetic-2"] });
  assert.match(sql, /^SELECT id FROM portway_knowledge/);
  assert.match(sql, /approval_status = 'approved'/);
  assert.match(sql, /source_url LIKE 'https:\/\/%'/);
  assert.match(sql, /trim\(body\) <> ''/);
  assert.match(sql, /LIMIT 20/);
  assert.ok(!/^UPDATE|^INSERT|^DELETE/i.test(sql.trim()));
  await assert.rejects(reviewDueKnowledge({}));
  await assert.rejects(reviewDueKnowledge({ KNOWLEDGE_DB: { prepare: () => { throw new Error("offline"); } } }));
  let scheduledPromise;
  await worker.scheduled({}, env, { waitUntil: promise => { scheduledPromise = promise; } });
  await scheduledPromise;
});
