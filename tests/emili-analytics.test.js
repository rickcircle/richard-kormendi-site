/* global process */
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, buildReport } from "../lib/emili/analytics.js";
import { deliverPending } from "../lib/emili/digest.js";

const event = (extra = {}) => ({ ts: 100, sessionId: "s1", visitorId: "v1", type: "pageview", path: "/", isReturning: false, ...extra });
test("unique browsers, visits, classification and strict report boundaries", () => {
  const s = summarize([event({ ts: 0 }), event(), event({ ts: 120, isReturning: true }), event({ ts: 130, sessionId: "s2", isReturning: true }), event({ ts: 200, visitorId: "v2", isReturning: true }), event({ ts: 201, visitorId: "v3" })], 0, 200);
  assert.equal(s.visitorCount, 2); assert.equal(s.sessionCount, 3);
  assert.equal(s.pageviews, 4); assert.equal(s.newVisitors, 1); assert.equal(s.returningVisitors, 1);
  assert.equal(s.visits.find(v => v.first === 100).isReturning, false);
});
test("deduplication, active time, sections, campaigns and unknown legacy identities", () => {
  const heartbeat = event({ type: "heartbeat", version: 2, activeMs: 15000, eventId: "h1" });
  const section = event({ type: "section_view", section: "about" });
  const s = summarize([event({ version: 2, utmSource: "meta", utmMedium: "paid", utmCampaign: "winter" }), heartbeat, heartbeat, section, section, event({ sessionId: "legacy", visitorId: "unknown", isReturning: null })], 0, 200);
  assert.equal(s.averageActiveMs, 15000); assert.equal(s.measuredVisits, 1);
  assert.equal(s.visitorCount, 1); assert.equal(s.unidentifiedVisits, 1);
  assert.deepEqual(s.tables.sections, [["/ · Meet Emili – bemutatkozás", 1]]);
  assert.deepEqual(s.tables.campaigns, [["meta / paid / winter", 1]]);
});
test("report escapes user strings and discloses truncation and missing measurements", () => {
  const events = Array.from({ length: 42 }, (_, i) => event({ ts: 100 + i, sessionId: `s${i}`, source: '<img src=x onerror="alert(1)">' }));
  const html = buildReport(summarize(events, 0, 200), 0, 200, { visitors: 1, pageviews: 42 });
  assert.ok(!html.includes("<img")); assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes("további 2")); assert.ok(html.includes("nincs aktív időmérés"));
});
test("failed email never advances checkpoint; retry reuses frozen payload and key", async () => {
  const calls = [];
  const client = { eval: async (script, args) => { if (!args) return 1000; calls.push(args); return 1; }, get: async () => "token" };
  const pending = { createdAt: 900, to: 999, idempotencyKey: "fixed-window", email: { html: "frozen" } };
  await assert.rejects(deliverPending(client, pending, "token", async () => ({ ok: false, status: 503 })));
  assert.equal(calls.length, 0);
  let first;
  await deliverPending(client, pending, "token", async (_url, init) => { first = init; return { ok: true }; });
  assert.equal(calls.length, 1); assert.equal(first.headers["Idempotency-Key"], "fixed-window");
  assert.equal(first.body, JSON.stringify(pending.email));
});
test("expired idempotency window and lost lock prevent sending", async () => {
  let sent = false;
  const client = { eval: async () => 24 * 3600000, get: async () => "other" };
  await assert.rejects(deliverPending(client, { createdAt: 0 }, "token", async () => { sent = true; }));
  assert.equal(sent, false);
  client.eval = async () => 100;
  await assert.rejects(deliverPending(client, { createdAt: 0 }, "token", async () => { sent = true; }));
  assert.equal(sent, false);
});

test("tracking rejects invalid payloads and non-POST requests before accessing Redis", async () => {
  const { default: handler } = await import("../lib/emili/track.js");
  const response = () => ({ statusCode: 0, status(code) { this.statusCode = code; return this; }, end() { return this; }, json() { return this; } });
  let res = response(); await handler({ method: "GET", headers: {} }, res); assert.equal(res.statusCode, 405);
  res = response(); await handler({ method: "POST", headers: {}, body: "invalid JSON" }, res); assert.equal(res.statusCode, 400);
  res = response(); await handler({ method: "POST", headers: {}, body: { type: "other", sessionId: "abc" } }, res); assert.equal(res.statusCode, 400);
  res = response(); await handler({ method: "POST", headers: { "user-agent": "ExampleBot" }, body: {} }, res); assert.equal(res.statusCode, 204);
});
test("cron fails closed when secret is absent or wrong", async () => {
  const { default: handler } = await import("../lib/emili/digest.js");
  const previous = process.env.CRON_SECRET;
  const response = () => ({ statusCode: 0, status(code) { this.statusCode = code; return this; }, json() { return this; } });
  try {
    delete process.env.CRON_SECRET;
    let res = response(); await handler({ method: "GET", headers: {} }, res); assert.equal(res.statusCode, 500);
    process.env.CRON_SECRET = "test-secret";
    res = response(); await handler({ method: "GET", headers: { authorization: "Bearer wrong" } }, res); assert.equal(res.statusCode, 401);
  } finally { if (previous === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = previous; }
});

test("empty windows send nothing and advance the checkpoint; next visitor triggers a report", async () => {
  const { createDigestHandler } = await import("../lib/emili/digest.js");
  const names = ["CRON_SECRET", "REDIS_URL", "RESEND_API_KEY", "DIGEST_FROM_EMAIL", "EMILI_DIGEST_TO_EMAIL"];
  const previous = Object.fromEntries(names.map(key => [key, process.env[key]]));
  const state = new Map(), events = [];
  let now = 100000000, sent = 0;
  const client = {
    get: async key => state.get(key) ?? null,
    set: async (key, value) => { state.set(key, value); return "OK"; },
    eval: async (script, options) => {
      if (!options) return now;
      if (script.includes("'NX'")) { state.set(options.keys[1], options.arguments[1]); return "OK"; }
      if (options.keys.length === 3) { state.set(options.keys[1], options.arguments[1]); state.delete(options.keys[2]); return 1; }
      state.delete(options.keys[0]); return 1;
    },
    lRange: async () => [], zRangeByScore: async () => events,
    hLen: async () => 1, hExists: async () => false, pExpire: async () => 1,
  };
  const handler = createDigestHandler({ connect: async () => client, send: async () => { sent++; return { ok: true }; } });
  const response = () => ({ status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; } });
  try {
    for (const key of names) process.env[key] = "test";
    let res = response(); await handler({ method: "GET", headers: { authorization: "Bearer test" } }, res);
    assert.equal(res.body.skipped, "No visitors"); assert.equal(sent, 0);
    assert.equal(Number(state.get("es:digest:last_run")), now - 1);
    now += 1000; events.push(JSON.stringify(event({ ts: now - 100 })));
    res = response(); await handler({ method: "GET", headers: { authorization: "Bearer test" } }, res);
    assert.equal(res.body.ok, true); assert.equal(sent, 1);
  } finally { for (const key of names) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; } }
});

test("manual report trigger is disabled by default and rejects unauthorized requests", async () => {
  const { default: handler } = await import("../api/emili-report.js");
  const previous = process.env.EMILI_REPORT_TRIGGER_SECRET;
  const response = () => ({ status(code) { this.code = code; return this; }, end() { return this; } });
  try {
    delete process.env.EMILI_REPORT_TRIGGER_SECRET;
    let res = response(); await handler({ method: "POST", headers: {} }, res); assert.equal(res.code, 404);
    process.env.EMILI_REPORT_TRIGGER_SECRET = "test-send-only";
    res = response(); await handler({ method: "POST", headers: {} }, res); assert.equal(res.code, 401);
    res = response(); await handler({ method: "GET", headers: {} }, res); assert.equal(res.code, 405);
  } finally { if (previous === undefined) delete process.env.EMILI_REPORT_TRIGGER_SECRET; else process.env.EMILI_REPORT_TRIGGER_SECRET = previous; }
});
