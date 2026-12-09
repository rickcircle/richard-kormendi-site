/* global process */
// Vercel Cron: existing twice-daily schedule in vercel.json, always UTC.
// Existing REDIS_URL, RESEND_API_KEY, DIGEST_FROM_EMAIL, DIGEST_TO_EMAIL,
// CRON_SECRET settings are reused; no recipient or schedule changes.
import { createClient } from "redis";
import emiliDigest from "../lib/emili/digest.js";
import { randomUUID } from "node:crypto";
import { summarize, buildReport, formatTime } from "../lib/analytics.js";

const LAST_RUN = "rk:digest:last_run";
const PENDING = "rk:digest:pending:v2";
const LOCK = "rk:digest:lock:v2";
const RETENTION = 30 * 24 * 60 * 60 * 1000;
let clientPromise;
function getRedis() {
  if (!clientPromise) {
    const client = createClient({ url: process.env.REDIS_URL });
    client.on("error", error => console.error("Analytics Redis:", error.message));
    clientPromise = client.connect().then(() => client).catch(error => {
      clientPromise = null;
      client.destroy();
      throw error;
    });
  }
  return clientPromise;
}
const RELEASE = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0";
const COMMIT = `if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[2], ARGV[2])
redis.call('DEL', KEYS[3])
return 1`;
const CLOCK = "local t=redis.call('TIME'); return tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)";
function parseEvents(raw) {
  return raw.flatMap(value => { try { return [JSON.parse(value)]; } catch { return []; } });
}

// A frozen payload plus Resend idempotency makes retries safe after timeouts.
// Stop after 23h rather than retry after Resend's 24h deduplication expires.
export async function deliverPending(client, pending, token, send = fetch) {
  const now = Number(await client.eval(CLOCK));
  if (now - pending.createdAt >= 23 * 60 * 60 * 1000) throw new Error("Pending report needs delivery review before retry (idempotency window).");
  if (await client.get(LOCK) !== token) throw new Error("Digest lock expired before delivery");
  const response = await send("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": pending.idempotencyKey },
    body: JSON.stringify(pending.email),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Email delivery failed (${response.status})`);
  const committed = await client.eval(COMMIT, { keys: [LOCK, LAST_RUN, PENDING], arguments: [token, String(pending.to)] });
  if (!committed) throw new Error("Email accepted; checkpoint pending retry with the same idempotency key");
}

async function richardDigest(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  if (!process.env.CRON_SECRET) return res.status(500).json({ error: "Missing cron authentication configuration" });
  const provided = req.headers.authorization?.replace(/^Bearer /, "") || req.query?.secret;
  if (provided !== process.env.CRON_SECRET) return res.status(401).json({ error: "Unauthorized" });
  if (!["REDIS_URL", "RESEND_API_KEY", "DIGEST_FROM_EMAIL", "DIGEST_TO_EMAIL"].every(key => process.env[key])) return res.status(500).json({ error: "Missing report configuration" });
  let client;
  const token = randomUUID();
  let locked = false;
  try {
    client = await getRedis();
    locked = Boolean(await client.set(LOCK, token, { NX: true, PX: 5 * 60 * 1000 }));
    if (!locked) return res.status(200).json({ ok: true, skipped: "Report already running" });
    const saved = await client.get(PENDING);
    let pending = saved ? JSON.parse(saved) : null;
    if (!pending) {
      // Exclude the current millisecond so a later event with the same timestamp
      // cannot fall behind the next exclusive checkpoint.
      const to = Number(await client.eval(CLOCK)) - 1;
      const checkpoint = await client.get(LAST_RUN);
      const from = checkpoint ? Number(checkpoint) : to - 24 * 60 * 60 * 1000;
      if (!Number.isFinite(from) || from >= to) throw new Error("Invalid analytics reporting window");
      const [legacy, current, pageviews, visitors, hadUnknown] = await Promise.all([
        client.lRange("rk:events", 0, -1),
        client.zRangeByScore("rk:events:v2", `(${from}`, String(to)),
        client.get("rk:totals:pageviews"), client.hLen("rk:visitors:first_seen"), client.hExists("rk:visitors:first_seen", "unknown"),
      ]);
      const summary = summarize(parseEvents([...legacy, ...current]), from, to);
      if (summary.sessionCount === 0) {
        const committed = await client.eval(COMMIT, { keys: [LOCK, LAST_RUN, PENDING], arguments: [token, String(to)] });
        if (!committed) throw new Error("Digest lock lost while skipping the empty report");
        return res.status(200).json({ ok: true, skipped: "No visitors", windowFrom: from, windowTo: to });
      }
      const html = buildReport(summary, from, to, { pageviews: pageviews || "0", visitors: Math.max(0, visitors - Number(hadUnknown)) });
      pending = {
        from, to, createdAt: to,
        idempotencyKey: `rk-analytics-${from}-${to}`,
        email: { from: process.env.DIGEST_FROM_EMAIL, to: process.env.DIGEST_TO_EMAIL, subject: `📊 richardkormendi.com — ${formatTime(from)} – ${formatTime(to)}`, html },
      };
      const stored = await client.eval("if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end return redis.call('SET', KEYS[2], ARGV[2], 'NX')", { keys: [LOCK, PENDING], arguments: [token, JSON.stringify(pending)] });
      if (!stored) throw new Error("Digest lock lost while preparing the report");
    }
    await deliverPending(client, pending, token);
    // Legacy clients may still append briefly. Retire the old list with a fixed TTL.
    await client.pExpire("rk:events", RETENTION, "NX").catch(() => {});
    return res.status(200).json({ ok: true, windowFrom: new Date(pending.from).toISOString(), windowTo: new Date(pending.to).toISOString() });
  } catch (error) {
    console.error("Analytics digest:", error.message);
    return res.status(500).json({ error: "Report unavailable; stored window retained for retry" });
  } finally {
    if (client && locked) await client.eval(RELEASE, { keys: [LOCK], arguments: [token] }).catch(() => {});
  }
}

// Both sites use the existing server-side credentials. Empty windows are skipped
// independently, and a failure on one site cannot prevent the other's report.
export async function runReports(req, reporters) {
  return Promise.all(reporters.map(async reporter => {
    const result = { status: 200, body: null };
    const response = {
      status(code) { result.status = code; return this; },
      json(body) { result.body = body; return this; },
      end() { return this; },
    };
    try { await reporter(req, response); }
    catch { result.status = 500; result.body = { error: "Report unavailable" }; }
    return result;
  }));
}

export default async function handler(req, res) {
  const secret = req.headers.authorization?.replace(/^Bearer /, "") || req.query?.secret;
  if (!process.env.EMILI_DIGEST_TO_EMAIL || req.method !== "GET" || !process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return richardDigest(req, res);
  }
  const [richard, emili] = await runReports(req, [richardDigest, emiliDigest]);
  console.info("Analytics reports completed:", JSON.stringify({ richard: richard.body, emili: emili.body }));
  return res.status(richard.status >= 400 || emili.status >= 400 ? 500 : 200).json({ richard: richard.body, emili: emili.body });
}
