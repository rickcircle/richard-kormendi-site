// Random browser IDs preserve continuity with the existing statistics.
// A visit expires after 30 minutes without a measured event.
const IDLE_TIMEOUT = 30 * 60 * 1000;
const fallbackVisitorId = randomId();
let memorySession = null;
let started = false;
let lastTick = 0;
let lastActivity = Date.now();
let lastPageview = null;
let pendingActiveMs = 0;
let activePath = null;
let currentLanguage = null;
const seenSections = new Set();

function randomId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function getVisitorId() {
  try {
    let id = localStorage.getItem("rk_vid");
    if (!id || id === "unknown") {
      id = randomId();
      localStorage.setItem("rk_vid", id);
    }
    return id;
  } catch {
    return fallbackVisitorId;
  }
}

function getSession(allowNewVisit = true) {
  const now = Date.now();
  let stored = memorySession;
  try {
    const id = sessionStorage.getItem("rk_sid");
    const last = Number(sessionStorage.getItem("rk_session_last"));
    if (id && id !== "unknown" && last > 0) stored = { id, last };
  } catch { /* Memory is used when storage is unavailable. */ }
  if (!stored || now - stored.last >= IDLE_TIMEOUT) {
    if (!allowNewVisit) return null;
    stored = { id: randomId(), last: now, attribution: null };
    try { sessionStorage.removeItem("rk_attribution"); } catch { /* Memory fallback. */ }
  }
  stored.last = now;
  const params = new URLSearchParams(window.location.search);
  const campaign = {
    source: params.get("utm_source"),
    medium: params.get("utm_medium"),
    campaign: params.get("utm_campaign"),
  };
  if (!stored.attribution) {
    try {
      stored.attribution = JSON.parse(sessionStorage.getItem("rk_attribution"));
    } catch { /* Use the current entry point. */ }
  }
  const hasCampaign = Object.values(campaign).some(Boolean);
  if (!stored.attribution || hasCampaign) {
    stored.attribution = { referrer: document.referrer || "", utm: campaign };
  }
  memorySession = stored;
  try {
    sessionStorage.setItem("rk_sid", stored.id);
    sessionStorage.setItem("rk_session_last", String(now));
    sessionStorage.setItem("rk_attribution", JSON.stringify(stored.attribution));
  } catch { /* Tracking continues with in-memory IDs. */ }
  return stored;
}

function isOwnerExcluded() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.has("rk_owner")) {
      if (params.get("rk_owner") === "0") localStorage.removeItem("rk_owner");
      else localStorage.setItem("rk_owner", "1");
    }
    return localStorage.getItem("rk_owner") === "1";
  } catch {
    return false;
  }
}

function getLang() {
  if (currentLanguage) return currentLanguage;
  const param = new URLSearchParams(window.location.search).get("lang");
  if (param === "hu" || param === "en") return param;
  return /^\/bemutatkozas\/?$/i.test(window.location.pathname) ? "hu" : "en";
}

function send(type, extra = {}) {
  if (isOwnerExcluded()) return;
  const session = getSession(type !== "heartbeat");
  if (!session) return;
  const payload = {
    ...extra,
    type,
    path: extra.path || window.location.pathname,
    sessionId: session.id,
    visitorId: getVisitorId(),
    device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "mobile" : "desktop",
    lang: extra.lang || getLang(),
    ...session.attribution,
    eventId: randomId(),
    version: 2,
  };
  const body = JSON.stringify(payload);
  if (navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" }))) return;
  fetch("/api/track", {
    method: "POST", body,
    headers: { "Content-Type": "application/json" },
    keepalive: true,
  }).catch(() => {});
}

function accrueTime() {
  const now = Date.now();
  // Count foreground reading for up to a minute after the last interaction.
  if (document.visibilityState === "visible" && document.hasFocus()) {
    pendingActiveMs += Math.max(0, Math.min(now, lastActivity + 60000) - lastTick);
  }
  lastTick = now;
}

function flushTime() {
  accrueTime();
  if (pendingActiveMs < 1) return;
  const elapsed = Math.min(60000, Math.round(pendingActiveMs));
  pendingActiveMs = 0;
  send("heartbeat", { activeMs: elapsed, path: activePath });
}

function start() {
  if (started) return;
  started = true;
  currentLanguage = getLang();
  lastTick = Date.now();
  activePath = window.location.pathname;
  setInterval(() => {
    try { flushTime(); } catch { /* Measurement must not interrupt the page. */ }
  }, 15000);
  if (typeof IntersectionObserver !== "undefined") {
    const observed = new WeakSet();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) track("section_view", { section: entry.target.id });
    }, { rootMargin: "0px 0px -25% 0px", threshold: 0 });
    const scan = () => document.querySelectorAll("section[id], main[id], main > [id]").forEach(element => {
      if (!observed.has(element)) { observed.add(element); observer.observe(element); }
    });
    scan();
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  }
  document.addEventListener("click", event => {
    const link = event.target.closest?.(".epk-nav-social, .epk-studio-card a, .epk-booking-trigger");
    if (!link) return;
    const label = link.classList.contains("epk-booking-trigger") ? "booking_section_open" : `outbound: ${new URL(link.href, window.location.href).hostname}`;
    track("click", { label });
  });
  const activity = () => {
    accrueTime();
    lastActivity = Date.now();
  };
  for (const event of ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"]) {
    window.addEventListener(event, activity, { passive: true });
  }
  window.addEventListener("pagehide", () => { try { flushTime(); } catch { /* Best effort. */ } });
  document.addEventListener("visibilitychange", () => {
    // The visibility has already changed, so account for the preceding short interval.
    if (document.visibilityState === "hidden") {
      pendingActiveMs += Math.max(0, Math.min(Date.now(), lastActivity + 60000) - lastTick);
      lastTick = Date.now();
      try { flushTime(); } catch { /* Best effort. */ }
    } else {
      lastTick = Date.now();
      lastActivity = lastTick;
    }
  });
  window.addEventListener("blur", () => {
    if (document.visibilityState === "visible") {
      pendingActiveMs += Math.max(0, Math.min(Date.now(), lastActivity + 60000) - lastTick);
      lastTick = Date.now();
    }
    try { flushTime(); } catch { /* Best effort. */ }
  });
  window.addEventListener("focus", () => { lastTick = Date.now(); lastActivity = lastTick; });
}

export function track(type, extra = {}) {
  if (isOwnerExcluded()) return;
  try {
    start();
    if (type === "pageview") {
      if (lastPageview?.path === window.location.pathname && Date.now() - lastPageview.ts < 1000) return;
      flushTime();
      activePath = window.location.pathname;
      lastPageview = { path: activePath, ts: Date.now() };
    }
    if (type === "click" && extra.label?.startsWith("lang_switch: ")) {
      extra = { ...extra, lang: extra.label.slice("lang_switch: ".length) };
    }
    if (type === "section_view") {
      const key = `${getSession().id}:${window.location.pathname}:${extra.section}`;
      if (seenSections.has(key)) return;
      seenSections.add(key);
    }
    if (extra.lang) currentLanguage = extra.lang;
    send(type, extra);
  } catch {
    // Measurement must never interrupt the page.
  }
}
