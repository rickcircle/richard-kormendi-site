/* global process */
// Vercel Cron: existing twice-daily schedule in vercel.json, always UTC.
// Existing REDIS_URL, RESEND_API_KEY, DIGEST_FROM_EMAIL, EMILI_DIGEST_TO_EMAIL,
// CRON_SECRET settings are reused; no recipient or schedule changes.
import { createClient } from "redis";
import { randomUUID, createHash } from "node:crypto";
import { summarize, buildReport, formatTime } from "./analytics.js";

const LAST_RUN = "es:digest:last_run";
const PENDING = "es:digest:pending:v2";
const LOCK = "es:digest:lock:v2";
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
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(`Email delivery failed (${response.status}): ${detail.message || detail.name || "Unknown provider error"}`);
  }
  const committed = await client.eval(COMMIT, { keys: [LOCK, LAST_RUN, PENDING], arguments: [token, String(pending.to)] });
  if (!committed) throw new Error("Email accepted; checkpoint pending retry with the same idempotency key");
}

export function createDigestHandler({ connect = getRedis, send = fetch } = {}) {
return async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  if (!process.env.CRON_SECRET) return res.status(500).json({ error: "Missing cron authentication configuration" });
  const provided = req.headers.authorization?.replace(/^Bearer /, "") || req.query?.secret;
  if (provided !== process.env.CRON_SECRET) return res.status(401).json({ error: "Unauthorized" });
  if (!["REDIS_URL", "RESEND_API_KEY", "DIGEST_FROM_EMAIL", "EMILI_DIGEST_TO_EMAIL"].every(key => process.env[key])) return res.status(500).json({ error: "Missing report configuration" });
  let client;
  const token = randomUUID();
  let locked = false;
  try {
    client = await connect();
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
        client.lRange("es:events", 0, -1),
        client.zRangeByScore("es:events:v2", `(${from}`, String(to)),
        client.get("es:totals:pageviews"), client.hLen("es:visitors:first_seen"), client.hExists("es:visitors:first_seen", "unknown"),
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
        stats: { sessionCount: summary.sessionCount, pageviewCount: summary.pageviews },
        idempotencyKey: `es-analytics-${from}-${to}`,
        email: { from: process.env.EMILI_DIGEST_FROM_EMAIL || process.env.DIGEST_FROM_EMAIL, to: process.env.EMILI_DIGEST_TO_EMAIL, subject: `📊 emilisimon.com — ${formatTime(from)} – ${formatTime(to)}`, html },
      };
      const stored = await client.eval("if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end return redis.call('SET', KEYS[2], ARGV[2], 'NX')", { keys: [LOCK, PENDING], arguments: [token, JSON.stringify(pending)] });
      if (!stored) throw new Error("Digest lock lost while preparing the report");
    }
    await deliverPending(client, pending, token, send);
    // Legacy clients may still append briefly. Retire the old list with a fixed TTL.
    await client.pExpire("es:events", RETENTION, "NX").catch(() => {});
    return res.status(200).json({ ok: true, ...pending.stats, windowFrom: new Date(pending.from).toISOString(), windowTo: new Date(pending.to).toISOString() });
  } catch (error) {
    console.error("Analytics digest:", error.message);
    return res.status(500).json({ error: "Report unavailable; stored window retained for retry" });
  } finally {
    if (client && locked) await client.eval(RELEASE, { keys: [LOCK], arguments: [token] }).catch(() => {});
  }
};
}

export default createDigestHandler();

// Owner-requested migration after Resend has explicitly rejected the test sender.
// Keep the report body/window frozen, and use a sender-specific idempotency key.
export async function replaceRejectedTestSender() {
  const from = process.env.EMILI_DIGEST_FROM_EMAIL;
  if (!from) throw new Error("Missing configured sender");
  const client = await getRedis();
  const token = randomUUID();
  if (!await client.set(LOCK, token, { NX: true, PX: 30000 })) throw new Error("Report currently running");
  try {
    const raw = await client.get(PENDING);
    if (!raw) return;
    const pending = JSON.parse(raw);
    if (pending.email.from === from) return;
    if (!pending.email.from.toLowerCase().includes("@resend.dev")) throw new Error("Only rejected test senders can be migrated");
    pending.email.from = from;
    pending.idempotencyKey += "-sender-" + createHash("sha256").update(from).digest("hex").slice(0, 12);
    await client.set(PENDING, JSON.stringify(pending));
  } finally { await client.eval(RELEASE, { keys: [LOCK], arguments: [token] }); }
}
