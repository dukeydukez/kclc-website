// KCLC email signature markup: the single source for the Word kit generator (Node)
// and the public builder page at kclcministries.org/signature (browser).
// Tables + inline styles + <font face> only: that is what survives Gmail and Outlook.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KCLCSignature = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const LOGO_PX = 64;
  const BRAND = Object.freeze({ navy: "131430", burgundy: "692638", gold: "F1C22A", grey: "5B5D6B" });
  const CHURCH = Object.freeze({
    name: "Kingsway Community Life Centre",
    phone: "416.510.0700",
    phoneTel: "+14165100700",
    web: "kclcministries.org",
    webUrl: "https://www.kclcministries.org",
    address: "73 Alness St., Unit 3, North York, ON",
    mapUrl: "https://maps.google.com/?q=73+Alness+St+Unit+3+North+York+ON",
    slogan: "Loving you back to life & destiny.",
    logoUrl: "https://kclcministries.org/email/kclc-signature-logo.png",
    social: Object.freeze([
      ["Instagram", "https://instagram.com/kclcministries"],
      ["Facebook", "https://facebook.com/kclcministries"],
      ["YouTube", "https://youtube.com/@KingswayCommunityLifeCentre"],
    ]),
  });

  const F = "Arial, Helvetica, sans-serif";
  const MSO = "mso-line-height-rule:exactly;";
  const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const face = (inner) => `<font face="${F}">${inner}</font>`;
  const a = (href, text, color) => `<a href="${esc(href)}" style="color:#${color};text-decoration:none;">${esc(text)}</a>`;
  const row = (inner, style) => `<tr><td style="${MSO}font-family:${F};${style}">${face(inner)}</td></tr>`;
  const dot = `<span style="color:#${BRAND.grey};">&nbsp;&nbsp;·&nbsp;&nbsp;</span>`;
  const contact = (inner, extra) => row(inner, `font-size:12px;line-height:24px;color:#${BRAND.grey};${extra || ""}`);
  const digits = (s) => String(s).replace(/[^\d]/g, "");

  // person: { name, title, email, cell? } — cell as typed, e.g. "647.283.9316".
  // An email that isn't a real address (a placeholder) stays plain text, never a dead mailto link.
  function contactRows(p) {
    const rows = [contact(a(`tel:${CHURCH.phoneTel}`, "P " + CHURCH.phone, BRAND.grey), "padding-top:4px;")];
    const cellDigits = p.cell ? digits(p.cell) : "";
    if (cellDigits.length >= 10) {
      const tel = cellDigits.length === 10 ? "+1" + cellDigits : "+" + cellDigits;
      rows.push(contact(a(`tel:${tel}`, "C " + p.cell, BRAND.grey)));
    }
    rows.push(contact(EMAIL_RE.test(p.email) ? a(`mailto:${p.email}`, p.email, BRAND.grey) : esc(p.email)));
    rows.push(contact(a(CHURCH.webUrl, CHURCH.web, BRAND.grey)));
    rows.push(contact(a(CHURCH.mapUrl, CHURCH.address, BRAND.grey)));
    return rows.join("");
  }

  function build(p, opts) {
    const logoUrl = (opts && opts.logoUrl) || CHURCH.logoUrl;
    const social = CHURCH.social.map(([l, u]) => a(u, l, BRAND.burgundy)).join(dot);
    // White panel: dark-mode clients that keep inline colours show it as a light card.
    return `<table cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="border-collapse:collapse;background-color:#ffffff;">
<tr><td colspan="2" style="${MSO}font-family:${F};padding:8px 8px 10px 8px;font-size:14px;line-height:20px;font-style:italic;color:#${BRAND.burgundy};background-color:#ffffff;">${face(esc(CHURCH.slogan))}</td></tr>
<tr>
  <td valign="top" width="${LOGO_PX}" style="padding:0 12px 8px 8px;background-color:#ffffff;"><a href="${CHURCH.webUrl}" style="text-decoration:none;"><img src="${esc(logoUrl)}" width="${LOGO_PX}" height="${LOGO_PX}" alt="KCLC" style="display:block;width:${LOGO_PX}px;height:${LOGO_PX}px;border:0;font-family:Arial,sans-serif;font-size:11px;font-weight:bold;color:#${BRAND.navy};"></a></td>
  <td valign="top" style="border-left:3px solid #${BRAND.gold};padding:0 8px 8px 12px;background-color:#ffffff;">
    <table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
      ${row(esc(p.name), `font-size:16px;line-height:20px;font-weight:bold;color:#${BRAND.navy};`)}
      ${row(esc(p.title), `font-size:13px;line-height:18px;color:#${BRAND.burgundy};`)}
      ${row(esc(CHURCH.name.toUpperCase()), `font-size:11px;line-height:18px;font-weight:bold;letter-spacing:0.2px;white-space:nowrap;color:#${BRAND.navy};`)}
      ${contactRows(p)}
      ${row(social, "font-size:12px;line-height:24px;padding-top:2px;")}
    </table>
  </td>
</tr>
</table>`;
  }

  // Plain-text version for clients that refuse HTML.
  function plain(p) {
    const lines = [CHURCH.slogan, "", p.name, p.title, CHURCH.name, "P " + CHURCH.phone];
    if (p.cell) lines.push("C " + p.cell);
    return lines.concat([p.email, CHURCH.web]).join("\n");
  }

  return Object.freeze({ build, plain, BRAND, CHURCH, LOGO_PX, EMAIL_RE });
});
