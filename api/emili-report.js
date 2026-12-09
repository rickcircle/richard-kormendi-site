/* global process */
import digest, { replaceRejectedTestSender } from "../lib/emili/digest.js";

// Optional send-only credential for an owner-requested report. The regular
// scheduler continues to use CRON_SECRET. No request can change the recipient.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const secret = process.env.EMILI_REPORT_TRIGGER_SECRET;
  if (!secret) return res.status(404).end();
  if (req.headers.authorization !== `Bearer ${secret}`) return res.status(401).end();
  if (req.body?.action === "domains") {
    const response = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    return res.status(response.status).json(response.ok
      ? { domains: (data.data || []).map(({ id, name, status, region }) => ({ id, name, status, region })) }
      : { error: data.name, message: data.message });
  }
  if (req.body?.action === "retry-configured-sender") await replaceRejectedTestSender();
  return digest({ method: "GET", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }, res);
}
