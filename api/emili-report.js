/* global process */
import digest from "../lib/emili/digest.js";

// Optional send-only credential for an owner-requested report. The regular
// scheduler continues to use CRON_SECRET. No request can change the recipient.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const secret = process.env.EMILI_REPORT_TRIGGER_SECRET;
  if (!secret) return res.status(404).end();
  if (req.headers.authorization !== `Bearer ${secret}`) return res.status(401).end();
  return digest({ method: "GET", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }, res);
}
