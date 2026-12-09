/* global process */
import { createClient } from "redis";

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const KNOWN_SOURCES = [
  { match: /(^|\.)google\.[a-z.]+$/, label: "Google keresés" },
  { match: /(^|\.)bing\.com$/, label: "Bing keresés" },
  { match: /(^|\.)duckduckgo\.com$/, label: "DuckDuckGo keresés" },
  { match: /(^|\.)instagram\.com$/, label: "Instagram" },
  { match: /(^|\.)(facebook\.com|fb\.com|fb\.me)$/, label: "Facebook" },
  { match: /(^|\.)(youtube\.com|youtu\.be)$/, label: "YouTube" },
  { match: /(^|\.)spotify\.com$/, label: "Spotify" },
  { match: /(^|\.)music\.apple\.com$/, label: "Apple Music" },
  { match: /(^|\.)tidal\.com$/, label: "Tidal" },
  { match: /(^|\.)tiktok\.com$/, label: "TikTok" },
  { match: /(^|\.)(twitter\.com|x\.com)$/, label: "X (Twitter)" },
  { match: /(^|\.)linkedin\.com$/, label: "LinkedIn" },
];

function classifyReferrer(referrer) {
  try {
    const host = new URL(referrer).hostname;
    if (["richardkormendi.com", "www.richardkormendi.com"].includes(host)) return "Belső oldal";
    return KNOWN_SOURCES.find(source => source.match.test(host))?.label || host;
  } catch {
    return "Közvetlen / ismeretlen";
  }
}

let clientPromise;
function getRedis() {
  if (!clientPromise) {
    const client = createClient({ url: process.env.REDIS_URL });
    client.on("error", err => console.error("Analytics Redis:", err.message));
    clientPromise = client.connect().then(() => client).catch(error => {
      clientPromise = null;
      client.destroy();
      throw error;
    });
  }
  return clientPromise;
}

// Server time, visitor registration, visit classification and counters are atomic.
// Existing visitor history and lifetime counters retain their original Redis keys.
const SAVE_EVENT = `
local event = cjson.decode(ARGV[1])
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local seenKey = 'rk:event:' .. ARGV[2]
if redis.call('EXISTS', seenKey) == 1 then return 0 end
local sessionKey = 'rk:session:' .. ARGV[3]
local state = redis.call('GET', sessionKey)
if state then
  state = cjson.decode(state)
else
  state = {isReturning = cjson.null}
  if event.identityKnown then
    local known = redis.call('HEXISTS', KEYS[2], event.visitorId)
    redis.call('HSETNX', KEYS[2], event.visitorId, tostring(now))
    state.isReturning = known == 1
  end
end
event.isReturning = state.isReturning
event.ts = now
redis.call('SET', sessionKey, cjson.encode(state), 'PX', ARGV[4])
redis.call('ZADD', KEYS[1], now, cjson.encode(event))
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - tonumber(ARGV[4]))
redis.call('PEXPIRE', KEYS[1], ARGV[4])
redis.call('SET', seenKey, '1', 'PX', ARGV[4])
if event.type == 'pageview' then redis.call('INCR', KEYS[3]) end
return 1
`;

function shortText(value, maxLength = 200) {
  return typeof value === "string" ? value.slice(0, maxLength) : null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  if (Number(req.headers["content-length"]) > 12000) return res.status(413).end();
  if (/bot|crawler|spider|headless/i.test(req.headers["user-agent"] || "")) return res.status(204).end();

  let body;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch {
    return res.status(400).end();
  }
  const allowedTypes = ["pageview", "section_view", "click", "heartbeat"];
  if (!allowedTypes.includes(body?.type) ||
      typeof body.sessionId !== "string" || !body.sessionId ||
      body.sessionId.length > 150) return res.status(400).end();

  const sessionId = body.sessionId;
  // Old clients without a visitor ID retain independent visits without merging everyone into "unknown".
  const visitorId = shortText(body.visitorId, 150);
  const usableVisitor = visitorId && visitorId !== "unknown" ? visitorId : `legacy-session:${sessionId}`;
  let city = shortText(req.headers["x-vercel-ip-city"], 120);
  try { city = city ? decodeURIComponent(city) : null; } catch { /* Preserve the header safely. */ }
  const { randomUUID, createHash } = await import("node:crypto");
  const eventId = shortText(body.eventId, 150) || randomUUID();
  const event = {
    type: body.type,
    path: shortText(body.path)?.split(/[?#]/)[0] || "/",
    section: shortText(body.section, 100),
    label: shortText(body.label),
    source: classifyReferrer(body.referrer),
    country: shortText(req.headers["x-vercel-ip-country"], 3),
    city,
    device: shortText(body.device, 30),
    lang: shortText(body.lang, 10),
    utmSource: shortText(body.utm?.source),
    utmMedium: shortText(body.utm?.medium),
    utmCampaign: shortText(body.utm?.campaign),
    sessionId,
    visitorId: usableVisitor,
    identityKnown: Boolean(visitorId && visitorId !== "unknown"),
    eventId,
    version: body.version === 2 ? 2 : 1,
    activeMs: body.type === "heartbeat" ? Math.min(60000, Math.max(0, Number(body.activeMs) || 0)) : 0,
  };
  const sessionKey = createHash("sha256").update(usableVisitor + ":" + sessionId).digest("hex");
  try {
    const client = await getRedis();
    await client.eval(SAVE_EVENT, {
      keys: ["rk:events:v2", "rk:visitors:first_seen", "rk:totals:pageviews"],
      arguments: [JSON.stringify(event), eventId, sessionKey, String(RETENTION_MS)],
    });
    return res.status(204).end();
  } catch (error) {
    console.error("Analytics event could not be saved:", error.message);
    return res.status(503).json({ error: "Measurement unavailable" });
  }
}
