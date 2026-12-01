/*
 * KLIK — card painters. Draw each face of the event card onto a 2D canvas.
 * Shared by the 3D card in the create flow and the invite page guests open.
 * No three.js here, so guests don't download it.
 */
/* ---------- constants ---------- */
export const TW = 1000, TH = 1400;                 // texture size, 5:7
const FONT_TITLE = `"La Machine Company", "Courier New", monospace`;
const FONT_MONO = `"Fragment Mono", ui-monospace, monospace`;
const FONT_SANS = `"Switzer", system-ui, sans-serif`;
const FONT_HAND = `"Caveat", cursive`;

/* ---------- small helpers ---------- */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ease = t => 1 - Math.pow(1 - t, 3);
const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
export const mixHex = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`; };
const rgba = (h, a) => `rgba(${hex(h).join(",")},${a})`;
const imgs = new Map();
export const loadImg = src => {
  if (!src) return Promise.resolve(null);
  if (!imgs.has(src)) imgs.set(src, new Promise(res => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }));
  return imgs.get(src);
};
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function wrap(g, text, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = []; let line = "";
  for (const w of words) { const t = line ? line + " " + w : w; if (g.measureText(t).width <= maxW || !line) line = t; else { lines.push(line); line = w; } }
  if (line) lines.push(line);
  return lines;
}
function clampLines(g, lines, maxW, max) {
  if (lines.length <= max) return lines;
  const out = lines.slice(0, max); let last = out[max - 1];
  while (last.length && g.measureText(last + "…").width > maxW) last = last.slice(0, -1);
  out[max - 1] = last.trimEnd() + "…"; return out;
}
const setSpacing = (g, px) => { if ("letterSpacing" in g) g.letterSpacing = px + "px"; };

/* ---------- 2D painters ---------- */
function paper(g, d, A) {
  const tint = d.theme.color || "#2a2a2a";
  g.fillStyle = mixHex("#ffffff", tint, d.theme.color ? 0.05 : 0.025); g.fillRect(0, 0, TW, TH);
  if (A.paper) { g.save(); g.globalAlpha = 0.28; g.globalCompositeOperation = "multiply"; g.drawImage(A.paper, 0, 0, TW, TH); g.restore(); }
  g.fillStyle = rgba(d.theme.color ? tint : "#9a9a9a", 0.32);
  for (let y = 25; y < TH; y += 25) for (let x = 25; x < TW; x += 25) { g.beginPath(); g.arc(x, y, 1.6, 0, 6.283); g.fill(); }
}
function frame(g, d) {
  const c = d.theme.color || "#1f1f1f";
  g.save(); g.strokeStyle = rgba(c, 0.6); g.lineWidth = 3; roundRect(g, 38, 38, TW - 76, TH - 76, 30); g.stroke();
  g.strokeStyle = rgba(c, 0.28); g.lineWidth = 1.5; roundRect(g, 52, 52, TW - 104, TH - 104, 22); g.stroke(); g.restore();
}

/* highlight the part of the card a form field controls */
function mark(g, d, r) {
  const c = d.theme.color || "#3b5bdb", [x, y, w, h] = r, pad = 18;
  g.save(); g.fillStyle = rgba(c, 0.2); roundRect(g, x - pad, y - pad, w + pad * 2, h + pad * 2, 18); g.fill();
  g.setLineDash([16, 10]); g.lineWidth = 5; g.strokeStyle = mixHex(c, "#141110", .5); g.stroke(); g.restore();
}
export const ZONES = { cover: {}, inL: {}, inR: {}, back: {} };
const finish = (g, d, face) => { const z = ZONES[face]; if (d.hl === "style" && face === "cover") { const c = d.theme.color || "#3b5bdb"; g.save(); g.setLineDash([16, 10]); g.lineWidth = 6; g.strokeStyle = rgba(c, .9); roundRect(g, 24, 24, TW - 48, TH - 48, 36); g.stroke(); g.restore(); } else if (d.hl && z[d.hl]) mark(g, d, z[d.hl]); };

export function paintFront(g, d, A) {
  const Z = ZONES.cover = {};
  paper(g, d, A); frame(g, d);
  const maxW = TW - 170, empty = !d.title.trim(), text = empty ? "Your event name" : d.title.trim();
  // title: one line if it fits, otherwise wrap (up to three lines) and shrink
  let size = 96, lines = [text];
  g.font = `${size}px ${FONT_TITLE}`;
  while (size > 64 && g.measureText(text).width > maxW) { size -= 2; g.font = `${size}px ${FONT_TITLE}`; }
  if (g.measureText(text).width > maxW) {
    for (size = 80; size >= 48; size -= 4) { g.font = `${size}px ${FONT_TITLE}`; lines = wrap(g, text, maxW); if (lines.length <= 3 && lines.every(l => g.measureText(l).width <= maxW)) break; }
    lines = clampLines(g, lines, maxW, 3);
  }
  g.fillStyle = empty ? "rgba(33,33,33,.32)" : "#212121"; g.textAlign = "center"; g.textBaseline = "alphabetic";
  const lh = size * 1.12; let y = 165 + size * .8;
  lines.forEach((l, i) => g.fillText(l, TW / 2, y + i * lh));
  let bottom = y + (lines.length - 1) * lh + size * .3;
  const tw = Math.max(...lines.map(l => g.measureText(l).width)); Z.title = [(TW - tw) / 2, y - size * .85, tw, bottom - (y - size * .85)];
  // illustration, kept at its own proportions
  if (A.ill) {
    const boxW = 560, boxH = 640, s = Math.min(boxW / A.ill.naturalWidth, boxH / A.ill.naturalHeight), w = A.ill.naturalWidth * s, h = A.ill.naturalHeight * s;
    const top = Math.max(bottom + 70, 380);
    g.drawImage(A.ill, (TW - w) / 2, top, w, h); bottom = top + h; Z.illus = [(TW - w) / 2, top, w, h];
  } else bottom = Math.max(bottom, 520);
  // date
  g.font = `400 30px ${FONT_MONO}`; setSpacing(g, 5); g.fillStyle = d.date ? "#424242" : "rgba(66,66,66,.35)";
  const dy = Math.min(bottom + 90, TH - 230), dt = (d.date || "Event date").toUpperCase(), dw = g.measureText(dt).width;
  g.fillText(dt, TW / 2, dy); setSpacing(g, 0); Z.date = [(TW - dw) / 2, dy - 30, dw, 40];
  if (!Z.illus) Z.illus = [TW / 2 - 200, (Z.title[1] + Z.title[3] + dy) / 2 - 120, 400, 200];
  // maker's mark
  if (A.logo) { const w = 128, h = w * 65 / 211; g.globalAlpha = .55; g.drawImage(A.logo, (TW - w) / 2, TH - 150, w, h); g.globalAlpha = 1; }
  finish(g, d, "cover");
}

function stamp(g, x, y, A, rot = 4) {
  g.save(); g.translate(x, y); g.rotate(rot * Math.PI / 180);
  g.shadowColor = "rgba(0,0,0,.28)"; g.shadowBlur = 10; g.shadowOffsetY = 3; g.fillStyle = "#fafafa"; g.fillRect(-78, -100, 156, 200); g.shadowColor = "transparent";
  if (A.stamp) { const iw = A.stamp.naturalWidth, ih = A.stamp.naturalHeight, r = Math.max(140 / iw, 184 / ih); g.save(); g.beginPath(); g.rect(-70, -92, 140, 184); g.clip(); g.drawImage(A.stamp, -iw * r / 2, -ih * r / 2, iw * r, ih * r); g.restore(); }
  else { g.fillStyle = "#111"; g.fillRect(-70, -92, 140, 184); }
  g.restore();
}
function label(g, text, x, y, align = "left") { g.font = `400 18px ${FONT_MONO}`; setSpacing(g, 3); g.fillStyle = "#757575"; g.textAlign = align; g.fillText(text.toUpperCase(), x, y); setSpacing(g, 0); }

/* inside, left page (back of the cover): the hosts' note */
export function paintInsideLeft(g, d, A) {
  const Z = ZONES.inL = {};
  paper(g, d, A); frame(g, d);
  const L = 110, R = TW - 110, note = d.back.note.trim();
  stamp(g, R - 70, 200, A);
  label(g, "A note for our guests", L, 150);
  if (d.rec) {   // a recorded message: drawn as a play chip guests will see on the invite
    const x = L, y = 210, w = 520, h = 96, c = d.theme.color || "#141110";
    g.save(); g.fillStyle = "#141110"; roundRect(g, x, y, w, h, 48); g.fill();
    g.fillStyle = mixHex(c, "#ffffff", .55); g.beginPath(); g.arc(x + 48, y + 48, 32, 0, 6.283); g.fill();
    g.fillStyle = "#141110"; g.beginPath(); g.moveTo(x + 40, y + 32); g.lineTo(x + 62, y + 48); g.lineTo(x + 40, y + 64); g.closePath(); g.fill();
    g.fillStyle = "#f5f1ea"; g.font = `600 28px ${FONT_SANS}`; g.textAlign = "left"; g.fillText(d.rec.kind === "video" ? "Video from the host" : "Voice note from the host", x + 100, y + 44);
    g.font = `400 22px ${FONT_MONO}`; g.fillStyle = "rgba(245,241,234,.65)"; const m = Math.floor(d.rec.dur / 60), sec = String(Math.round(d.rec.dur % 60)).padStart(2, "0"); g.fillText(`${m}:${sec} · tap to play`, x + 100, y + 76);
    g.restore(); Z.rec = [x, y, w, h];
  }
  g.font = `500 56px ${FONT_HAND}`; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = note ? "#2b3a67" : "rgba(43,58,103,.35)";
  const lines = note ? clampLines(g, note.split("\n").flatMap(p => wrap(g, p, R - L)), R - L, 9) : wrap(g, "Your message to guests appears here.", R - L);
  const lh = 74, top = Math.max(420, (TH - lines.length * lh) / 2);
  lines.forEach((l, i) => g.fillText(l, L, top + i * lh));
  Z.note = [L, top - 56, R - L, lines.length * lh + 10];
  if (d.back.hosts) { g.font = `600 58px ${FONT_HAND}`; g.fillStyle = "#2b3a67"; g.textAlign = "right"; g.fillText("— " + d.back.hosts, R, Math.min(TH - 170, top + lines.length * lh + 90)); }
  finish(g, d, "inL");
}

/* inside, right page: the event details */
export function paintInsideRight(g, d, A) {
  const Z = ZONES.inR = {};
  paper(g, d, A); frame(g, d);
  const L = 110, R = TW - 110, mid = TW / 2;
  if (A.logo) g.drawImage(A.logo, L, 120, 150, 150 * 65 / 211);
  label(g, "You're invited to", L, 300);
  const t = d.title.trim() || "Your event name";
  let size = 72; g.font = `${size}px ${FONT_TITLE}`; let lines = wrap(g, t, R - L);
  while ((lines.length > 2 || lines.some(l => g.measureText(l).width > R - L)) && size > 44) { size -= 4; g.font = `${size}px ${FONT_TITLE}`; lines = wrap(g, t, R - L); }
  lines = clampLines(g, lines, R - L, 2);
  g.fillStyle = d.title.trim() ? "#212121" : "rgba(33,33,33,.32)"; g.textAlign = "left";
  lines.forEach((l, i) => g.fillText(l, L, 300 + size * 1.25 + i * size * 1.12));
  Z.title = [L, 300 + size * .35, R - L, lines.length * size * 1.12];
  const rows = [["When", d.back.when], ["Where", d.back.where], ["Hosted by", d.back.hosts], ["Dress code", d.back.dress]];
  const top = 640, rh = 165;
  g.strokeStyle = "rgba(20,17,16,.18)"; g.lineWidth = 2; g.beginPath();
  for (let i = 0; i <= 2; i++) { g.moveTo(L, top + i * rh); g.lineTo(R, top + i * rh); }
  g.moveTo(mid, top); g.lineTo(mid, top + 2 * rh); g.stroke();
  rows.forEach(([k, v], i) => {
    const x = i % 2 ? mid + 28 : L, y = top + Math.floor(i / 2) * rh + 48, w = i % 2 ? R - mid - 28 : mid - L - 28;
    Z[["when", "where", "hosts", "dress"][i]] = [x - 6, y - 30, w, rh - 30];
    label(g, k, x, y);
    g.font = `600 30px ${FONT_SANS}`; g.fillStyle = v ? "#212121" : "#bdbdbd"; g.textAlign = "left";
    clampLines(g, wrap(g, v || "—", w), w, 2).forEach((l, j) => g.fillText(l, x, y + 48 + j * 36));
  });
  g.font = `500 22px ${FONT_SANS}`; g.fillStyle = "#757575"; g.textAlign = "left"; g.fillText("Memories collected with KLIK", L, TH - 120);
  finish(g, d, "inR");
}

/* outside back */
export function paintBack(g, d, A) {
  paper(g, d, A);
  if (A.logo) { const w = 240; g.drawImage(A.logo, (TW - w) / 2, TH / 2 - 60, w, w * 65 / 211); }
  g.textAlign = "center"; label(g, "Memories collected with KLIK", TW / 2, TH - 130, "center");
  if (d.theme.name) label(g, d.theme.name + " edition", TW / 2, TH / 2 + 80, "center");
}


/* paint every face into fresh canvases (used by the invite page) */
export async function paintCard(d, opts = {}) {
  const [paperImg, ill, st, logo] = await Promise.all([loadImg(opts.paperSrc), loadImg(d.illus), loadImg(d.theme.swatch), loadImg(opts.logoSrc)]);
  const A = { paper: paperImg, ill, stamp: st, logo }, out = {};
  for (const [k, fn] of Object.entries({ cover: paintFront, inL: paintInsideLeft, inR: paintInsideRight, back: paintBack })) {
    const c = document.createElement("canvas"); c.width = TW; c.height = TH; fn(c.getContext("2d"), d, A); out[k] = c;
  }
  return out;
}
