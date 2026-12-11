// Email clients may reset table-cell styles or remove the <head> entirely.
// Keep readable light-mode defaults inline; dark-mode styles always change
// foreground and background together rather than relying on inherited colors.
export const cellStyle = "padding:10px 12px;color:#1f2937;background-color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;vertical-align:top;overflow-wrap:anywhere;word-break:break-word;";
export const textStyle = "color:#1f2937;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;";
export const noteStyle = "color:#475467;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;";
export const headingStyle = "color:#101828;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:28px;margin:28px 0 10px;";

export function wrapReport(content, accentDark) {
  return `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Látogatottsági riport</title>
<style>
:root { color-scheme:light dark; supported-color-schemes:light dark; }
@media (prefers-color-scheme:dark) {
  .report-shell { background-color:#0f172a!important; color:#f8fafc!important; }
  .report-card,.report-content,.report-table,.report-cell,.report-visit { background-color:#111827!important; color:#f8fafc!important; }
  .report-content h1,.report-content h2,.report-content p,.report-visit strong { color:#f8fafc!important; }
  .report-content .report-note { color:#cbd5e1!important; }
  .report-content .report-accent { color:${accentDark}!important; }
  .report-card,.report-visit { border-color:#475569!important; }
}
</style>
</head>
<body class="report-shell" bgcolor="#f1f5f9" style="margin:0;padding:0;background-color:#f1f5f9;${textStyle}">
<table role="presentation" class="report-shell" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f5f9" style="width:100%;border-collapse:collapse;background-color:#f1f5f9;">
<tr><td class="report-shell" align="center" bgcolor="#f1f5f9" style="padding:20px 12px;background-color:#f1f5f9;${textStyle}">
<table role="presentation" class="report-card" width="680" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:680px;background-color:#ffffff;border:1px solid #cbd5e1;border-collapse:separate;">
<tr><td class="report-content" bgcolor="#ffffff" style="padding:20px;text-align:left;background-color:#ffffff;${textStyle}">
${content}
</td></tr></table>
</td></tr></table>
</body></html>`;
}
