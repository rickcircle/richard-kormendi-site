import { test } from "node:test";
import assert from "node:assert/strict";
import * as richard from "../lib/analytics.js";
import * as emili from "../lib/emili/analytics.js";

function contrast(foreground, background) {
  const luminance = hex => {
    const rgb = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255)
      .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  };
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const declarations = style => Object.fromEntries(style.split(";").filter(Boolean).map(part => {
  const colon = part.indexOf(":");
  return [part.slice(0, colon).trim(), part.slice(colon + 1).trim().replace(/!important/g, "")];
}));

for (const [site, report] of [["Richard", richard], ["Emili", emili]]) {
  const events = [
    { ts: 100, type: "pageview", path: "/", visitorId: "v1", sessionId: "s1", isReturning: false, version: 2, source: "Google", country: "HU", device: "mobile", lang: "hu" },
    { ts: 110, type: "section_view", path: "/", section: "about", visitorId: "v1", sessionId: "s1" },
    { ts: 120, type: "click", label: "Árvíztűrő tükörfúrógép <script>", visitorId: "v1", sessionId: "s1" },
  ];
  const html = report.buildReport(report.summarize(events, 0, 200), 0, 200, { visitors: 1, pageviews: 1 });

  test(`${site}: cells stay legible when the email client removes head styles`, () => {
    const fallback = html.replace(/<style>[\s\S]*?<\/style>/g, "");
    const cells = [...fallback.matchAll(/<td\b[^>]*style="([^"]*)"/g)];
    assert.ok(cells.length > 10);
    for (const [, style] of cells) {
      const css = declarations(style);
      assert.ok(css.color && css["background-color"], "cell must define both colors inline");
      assert.ok(contrast(css.color, css["background-color"]) >= 4.5, "normal text must meet AA contrast");
      assert.ok(parseFloat(css["font-size"]) >= 16, "report cells must remain at least 16px");
    }
    assert.ok(html.includes('charset="utf-8"'));
    assert.ok(html.includes("Árvíztűrő tükörfúrógép &lt;script&gt;"));
  });

  test(`${site}: dark mode changes foreground and background together`, () => {
    assert.ok(html.includes("prefers-color-scheme:dark"));
    const pairs = [...html.matchAll(/background-color:(#[0-9a-f]{6})!important;\s*color:(#[0-9a-f]{6})!important/g)];
    assert.ok(pairs.length >= 2);
    for (const [, background, foreground] of pairs) assert.ok(contrast(foreground, background) >= 4.5);
    for (const [, size] of html.matchAll(/font-size:(\d+)px/g)) assert.ok(Number(size) >= 14);
  });
}
