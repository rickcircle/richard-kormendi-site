import { cellStyle, textStyle, noteStyle, headingStyle, wrapReport } from "./report-style.js";
export const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const increment = (map, key) => map.set(key || "Ismeretlen", (map.get(key || "Ismeretlen") || 0) + 1);
const top = map => [...map].sort((a, b) => b[1] - a[1]);
export const formatTime = ts => new Date(ts).toLocaleString("hu-HU", { timeZone: "Europe/Budapest", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const formatDuration = ms => { const seconds = Math.round(ms / 1000); return `${Math.floor(seconds / 60)} perc ${seconds % 60} mp`; };
const sections = { about: "Rólam", music: "Zene", releases: "Kiadások", press: "Sajtó", shows: "Koncertek", photos: "Fotók", contact: "Kapcsolat", eleje: "Bemutatkozás", videok: "Videók", fellepes: "Fellépések", videoklipek: "Videóklipek", sajto: "Sajtó", fotok: "Fotók", kapcsolat: "Kapcsolat", orokzoldek: "Örökzöldek és popslágerek", klasszikusok: "Klasszikus dallamok", "sajat-dalok": "Saját dalok" };
const language = code => ({ hu: "Magyar", en: "Angol" }[code] || code || "Ismeretlen");
const device = code => ({ mobile: "Mobil", desktop: "Asztali gép" }[code] || code || "Ismeretlen");
function action(label) {
  const names = { hire_form_success: "Ajánlatkérés elküldve", booking_form_success: "Foglalási űrlap elküldve", newsletter_signup: "Hírlevél-feliratkozás", epk_booking_contact: "Kapcsolati e-mail megnyitása", booking_section_open: "Fellépés szakasz megnyitása", epk_career_open: "Szakmai életút megnyitása", epk_pdf_download: "Sajtóanyag nyomtatása / PDF", navbar_spotify: "Spotify megnyitása" };
  if (names[label]) return names[label];
  for (const [prefix, text] of [["epk_video: ", "Videólejátszó megnyitása: "], ["epk_stream: ", "Zenei / közösségi link: "], ["epk_press: ", "Sajtócikk: "], ["epk_photo_download: ", "Fotó letöltése: "], ["outbound: ", "Külső oldal: "], ["lang_switch: ", "Nyelvváltás: "]]) {
    if (label.startsWith(prefix)) return text + label.slice(prefix.length);
  }
  return label;
}
function country(code) {
  if (!code) return "";
  try { return new Intl.DisplayNames(["hu"], { type: "region" }).of(code); } catch { return code; }
}

// Aggregate only (from, to], and tolerate legacy events during the rollout.
export function summarize(events, from, to) {
  const sessions = new Map(), visitors = new Map(), dedup = new Set(), reached = new Set();
  const maps = Object.fromEntries(["sources", "campaigns", "locations", "devices", "languages", "sections", "pages", "clicks", "conversions"].map(key => [key, new Map()]));
  let pageviews = 0;
  for (const event of [...events].filter(e => e && Number.isFinite(e.ts) && e.ts > from && e.ts <= to).sort((a, b) => a.ts - b.ts)) {
    if (event.eventId && dedup.has(event.eventId)) continue;
    if (event.eventId) dedup.add(event.eventId);
    if (!event.sessionId) continue;
    const known = event.identityKnown !== false && event.visitorId && event.visitorId !== "unknown";
    const key = `${known ? event.visitorId : "legacy"}:${event.sessionId}`;
    if (!sessions.has(key)) sessions.set(key, { first: event.ts, activeMs: 0, measured: false, isReturning: event.isReturning, pages: new Set(), sections: new Set(), clicks: new Set(), source: event.source, location: [event.city, country(event.country)].filter(Boolean).join(", "), device: event.device, lang: event.lang, campaign: [event.utmSource, event.utmMedium, event.utmCampaign].map(x => x || "—").join(" / "), hasCampaign: Boolean(event.utmSource || event.utmMedium || event.utmCampaign) });
    const visit = sessions.get(key);
    // Preserve the first known classification; never turn a new visit into returning mid-visit.
    if (typeof visit.isReturning !== "boolean" && typeof event.isReturning === "boolean") visit.isReturning = event.isReturning;
    if (known && typeof visitors.get(event.visitorId) !== "boolean") visitors.set(event.visitorId, event.isReturning);
    visit.measured ||= event.version === 2;
    if (event.type === "heartbeat") visit.activeMs += Math.max(0, Math.min(60000, Number(event.activeMs) || 0));
    if (event.type === "pageview") { pageviews++; increment(maps.pages, event.path); visit.pages.add(event.path || "/"); }
    if (event.type === "section_view" && event.section) {
      const sectionKey = `${key}:${event.path}:${event.section}`;
      if (!reached.has(sectionKey)) { reached.add(sectionKey); increment(maps.sections, `${event.path || "/"} · ${sections[event.section] || event.section}`); }
      visit.sections.add(sections[event.section] || event.section);
    }
    if (event.type === "click" && event.label) {
      increment(maps.clicks, action(event.label)); visit.clicks.add(action(event.label));
      if (/^(hire_form_success|booking_form_success|newsletter_signup)$/.test(event.label)) increment(maps.conversions, action(event.label));
    }
  }
  for (const visit of sessions.values()) {
    increment(maps.sources, visit.source);
    if (visit.hasCampaign) increment(maps.campaigns, visit.campaign);
    increment(maps.locations, visit.location);
    increment(maps.devices, device(visit.device)); increment(maps.languages, language(visit.lang));
  }
  const visits = [...sessions.values()].sort((a, b) => b.first - a.first);
  const measured = visits.filter(v => v.measured);
  return { visits, visitorCount: visitors.size, sessionCount: visits.length, pageviews,
    newVisitors: [...visitors.values()].filter(v => v === false).length,
    returningVisitors: [...visitors.values()].filter(v => v === true).length,
    unknownVisitors: [...visitors.values()].filter(v => typeof v !== "boolean").length,
    unidentifiedVisits: [...sessions.keys()].filter(k => k.startsWith("legacy:")).length,
    measuredVisits: measured.length,
    averageActiveMs: measured.length ? measured.reduce((sum, v) => sum + v.activeMs, 0) / measured.length : null,
    tables: Object.fromEntries(Object.entries(maps).map(([key, map]) => [key, top(map)])),
  };
}

function table(rows) {
  const overflow = rows.length > 15 ? `<p class="report-note" style="${noteStyle}">További ${rows.length - 15} tétel szerepel az összesítésekben.</p>` : "";
  return `<table class="report-table" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;table-layout:fixed;border-collapse:collapse;background-color:#ffffff;">${rows.length ? rows.slice(0, 15).map(([label, count]) => `<tr><td class="report-cell" width="70%" bgcolor="#ffffff" style="${cellStyle}">${escapeHtml(label)}</td><td class="report-cell" width="30%" bgcolor="#ffffff" style="${cellStyle}text-align:right;font-weight:700;">${count}</td></tr>`).join("") : `<tr><td class="report-cell" bgcolor="#ffffff" style="${cellStyle}">Nincs mért adat ebben az időszakban.</td></tr>`}</table>${overflow}`;
}
export function buildReport(summary, from, to, totals) {
  const s = summary, esc = escapeHtml;
  const block = (title, rows) => `<h2 style="${headingStyle}">${title}</h2>${table(rows)}`;
  const visits = s.visits.slice(0, 40).map(v => {
    const classification = v.isReturning === false ? "Új böngésző" : v.isReturning === true ? "Visszatérő böngésző" : "Ismeretlen besorolás";
    return `<div class="report-visit" style="padding:16px 0;background-color:#ffffff;border-bottom:1px solid #cbd5e1;${textStyle}"><strong>${esc(formatTime(v.first))} · ${classification}</strong><br>${esc(v.location || "Ismeretlen hely")} · ${esc(v.source || "Ismeretlen forrás")} · ${esc(device(v.device))}<br>Aktív idő: ${v.measured ? esc(formatDuration(v.activeMs)) : "nincs aktív időmérés"}<br>Oldalak: ${esc([...v.pages].join(", ") || "folytatódó látogatás")}<br>Szakaszok: ${esc([...v.sections].join(", ") || "—")}<br>Műveletek: ${esc([...v.clicks].join(", ") || "—")}</div>`;
  }).join("");
  return wrapReport(`<p class="report-accent" style="color:#7c2d12;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;font-weight:700;">richardkormendi.com · látogatottsági riport</p><h1 style="color:#101828;font-family:Arial,Helvetica,sans-serif;font-size:26px;line-height:34px;margin:12px 0 24px;">${esc(formatTime(from))} – ${esc(formatTime(to))}</h1>
${table([["Egyedi böngészők", s.visitorCount], ["Látogatások (ebben az időszakban aktív)", s.sessionCount], ["Oldalmegtekintések", s.pageviews], ["Új / visszatérő böngészők", `${s.newVisitors} / ${s.returningVisitors}`], ["Átlagos mért aktív idő / látogatás", s.averageActiveMs === null ? "Nincs adat" : esc(formatDuration(s.averageActiveMs))]])}
<p class="report-note" style="${noteStyle}">Az aktív idő ${s.measuredVisits} látogatásnál mérhető. Azonosíthatatlan látogatás: ${s.unidentifiedVisits}; ismeretlen előzményű böngésző: ${s.unknownVisitors}.</p>
${block("Melyik oldalakat nyitották meg? (megtekintések)", s.tables.pages)}
${block("Melyik szakaszig jutottak? (látogatások oldalanként)", s.tables.sections)}
${block("Jelentkezések és feliratkozások (események)", s.tables.conversions)}
${block("Műveletek és kattintások (események)", s.tables.clicks)}
${block("Honnan érkeztek? (látogatások)", s.tables.sources)}
${block("Kampány: forrás / médium / kampánynév (látogatások)", s.tables.campaigns)}
${block("Ország és város (hozzávetőleges, látogatások)", s.tables.locations)}
${block("Eszközök (látogatások)", s.tables.devices)}
${block("Belépési nyelv (látogatások)", s.tables.languages)}
<h2 style="${headingStyle}">Látogatások részletei</h2>${visits || "Nem volt mért látogatás."}
${s.sessionCount > 40 ? `<p style="${textStyle}">A legutóbbi 40 látogatás látható; további ${s.sessionCount - 40} szerepel az összesítésekben.</p>` : ""}
<p style="${textStyle}">Indulás óta: ${esc(totals.visitors)} böngészőazonosító · ${esc(totals.pageviews)} oldalmegtekintés.</p>
<p class="report-note" style="${noteStyle}">Mérési tudnivalók: az egyedi böngésző nem azonos egy személlyel. Új eszköz vagy törölt tároló új látogatót jelenthet. Az aktív idő a látható, fókuszban lévő oldal idejének becslése; 60 másodperc tétlenség után szünetel. A szakasz megjelenése nem bizonyítja az elolvasást; a videó lejátszójának megnyitása nem jelenti a teljes videó megnézését. A blokkolók és a hálózati hibák miatt a mérés hiányos lehet; az egyszerű botszűrés nem teljes. A riport csak az előző sikeres összefoglaló utáni, fent jelzett időszakot tartalmazza; egy hosszú látogatás több riportban is szerepelhet. A részletes események megőrzése 30 nap. Saját böngésződ kizárása: <a class="report-accent" style="color:#7c2d12;text-decoration:underline;" href="https://richardkormendi.com/?rk_owner=1">saját látogatások kizárása</a> (böngészőnként).</p>`, "#fdba74");
}
