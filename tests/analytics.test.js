/* global process */
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { summarize, buildReport } from "../lib/analytics.js";
import { deliverPending } from "../api/analytics-digest.js";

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
  assert.deepEqual(s.tables.sections, [["/ · Rólam", 1]]);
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

// Exercise the real browser module with storage, clock and visibility stubs.
test("browser keeps attribution and IDs per visit, rotates after inactivity, tracks language and reading", async () => {
  let now = 100000;
  const messages = [], listeners = {}, timers = [];
  const storage = () => { const data = new Map(); return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) }; };
  const location = { pathname: "/", search: "?utm_source=meta&utm_medium=paid&utm_campaign=launch" };
  const context = {
    Date: class extends Date { static now() { return now; } }, Math, URLSearchParams, Blob,
    crypto: { randomUUID: () => `id-${Math.random()}` }, localStorage: storage(), sessionStorage: storage(),
    navigator: { userAgent: "browser", sendBeacon: (_url, blob) => { messages.push(blob); return true; } },
    document: { referrer: "https://example.com", documentElement: { lang: "en" }, visibilityState: "visible", hasFocus: () => true, addEventListener: (key, fn) => { listeners[key] = fn; } },
    window: { location, addEventListener: (key, fn) => { listeners[key] = fn; } },
    setInterval: fn => timers.push(fn),
  };
  const source = (await readFile(new URL("../src/utils/track.js", import.meta.url), "utf8")).replace("export function track", "function track");
  vm.createContext(context); vm.runInContext(source + "\nglobalThis.measure = track;", context);
  context.measure("pageview"); context.measure("pageview");
  now += 15000; timers[0]();
  location.pathname = "/bio"; location.search = "";
  context.measure("pageview"); context.measure("click", { label: "lang_switch: hu" });
  context.measure("click", { label: "test" });
  now += 31 * 60000; context.measure("pageview");
  const payloads = await Promise.all(messages.map(async blob => JSON.parse(await blob.text())));
  const pages = payloads.filter(p => p.type === "pageview");
  assert.equal(pages.length, 3); assert.equal(pages[0].sessionId, pages[1].sessionId);
  assert.notEqual(pages[1].sessionId, pages[2].sessionId);
  assert.equal(pages[1].utm.campaign, "launch"); assert.equal(pages[2].utm.campaign, null);
  assert.equal(payloads.find(p => p.label === "test").lang, "hu");
  assert.equal(payloads.find(p => p.type === "heartbeat").activeMs, 15000);
});

test("tracking rejects invalid payloads and non-POST requests before accessing Redis", async () => {
  const { default: handler } = await import("../api/track.js");
  const response = () => ({ statusCode: 0, status(code) { this.statusCode = code; return this; }, end() { return this; }, json() { return this; } });
  let res = response(); await handler({ method: "GET", headers: {} }, res); assert.equal(res.statusCode, 405);
  res = response(); await handler({ method: "POST", headers: {}, body: "invalid JSON" }, res); assert.equal(res.statusCode, 400);
  res = response(); await handler({ method: "POST", headers: {}, body: { type: "other", sessionId: "abc" } }, res); assert.equal(res.statusCode, 400);
  res = response(); await handler({ method: "POST", headers: { "user-agent": "ExampleBot" }, body: {} }, res); assert.equal(res.statusCode, 204);
});
test("cron fails closed when secret is absent or wrong", async () => {
  const { default: handler } = await import("../api/analytics-digest.js");
  const previous = process.env.CRON_SECRET;
  const response = () => ({ statusCode: 0, status(code) { this.statusCode = code; return this; }, json() { return this; } });
  try {
    delete process.env.CRON_SECRET;
    let res = response(); await handler({ method: "GET", headers: {} }, res); assert.equal(res.statusCode, 500);
    process.env.CRON_SECRET = "test-secret";
    res = response(); await handler({ method: "GET", headers: { authorization: "Bearer wrong" } }, res); assert.equal(res.statusCode, 401);
  } finally { if (previous === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = previous; }
});

test("empty Richard report does not skip Emili report", async () => {
  const { runReports } = await import("../api/analytics-digest.js");
  let sent = 0;
  const results = await runReports({}, [async (_req, res) => res.status(200).json({ skipped: "No visitors" }), async (_req, res) => { sent++; res.status(200).json({ ok: true }); }]);
  assert.equal(sent, 1); assert.equal(results[0].body.skipped, "No visitors"); assert.equal(results[1].body.ok, true);
});
test("one failed report does not prevent the other site from sending", async () => {
  const { runReports } = await import("../api/analytics-digest.js");
  let sent = false;
  const results = await runReports({}, [async () => { throw new Error("Unavailable"); }, async (_req, res) => { sent = true; res.status(200).json({ ok: true }); }]);
  assert.equal(sent, true); assert.equal(results[0].status, 500); assert.equal(results[1].status, 200);
});
