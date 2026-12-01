/*
 * KLIK — interactive 3D event card.
 *
 * Data flow:  design object (built by the app from the event draft)
 *             → 2D painters (paintFront / paintBack draw onto offscreen canvases)
 *             → CanvasTextures on a real card mesh (rounded, with thickness and edges)
 *
 * Typing only repaints the affected face and flags its texture for upload; the
 * geometry, materials and scene are created once.
 */
import * as THREE from "../vendor/three.module.min.js";

/* ---------- constants ---------- */
const TW = 1000, TH = 1400;                 // texture size, 5:7
const CW = 5, CH = 7, RAD = 0.3; // card size in scene units
const PITCH_MAX = 40, ZOOM_MIN = 0.75, ZOOM_MAX = 1.9;
const FONT_TITLE = `"La Machine Company", "Courier New", monospace`;
const FONT_MONO = `"Fragment Mono", ui-monospace, monospace`;
const FONT_SANS = `"Switzer", system-ui, sans-serif`;
const FONT_HAND = `"Caveat", cursive`;

/* ---------- small helpers ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => 1 - Math.pow(1 - t, 3);
const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixHex = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`; };
const rgba = (h, a) => `rgba(${hex(h).join(",")},${a})`;
const imgs = new Map();
const loadImg = src => {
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

export function paintFront(g, d, A) {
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
  // illustration, kept at its own proportions
  if (A.ill) {
    const boxW = 560, boxH = 640, s = Math.min(boxW / A.ill.naturalWidth, boxH / A.ill.naturalHeight), w = A.ill.naturalWidth * s, h = A.ill.naturalHeight * s;
    const top = Math.max(bottom + 70, 380);
    g.drawImage(A.ill, (TW - w) / 2, top, w, h); bottom = top + h;
  } else bottom = Math.max(bottom, 520);
  // date
  g.font = `400 30px ${FONT_MONO}`; setSpacing(g, 5); g.fillStyle = d.date ? "#424242" : "rgba(66,66,66,.35)";
  g.fillText((d.date || "Event date").toUpperCase(), TW / 2, Math.min(bottom + 90, TH - 230)); setSpacing(g, 0);
  // maker's mark
  if (A.logo) { const w = 128, h = w * 65 / 211; g.globalAlpha = .55; g.drawImage(A.logo, (TW - w) / 2, TH - 150, w, h); g.globalAlpha = 1; }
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
  paper(g, d, A); frame(g, d);
  const L = 110, R = TW - 110, note = d.back.note.trim();
  stamp(g, R - 70, 200, A);
  label(g, "A note for our guests", L, 150);
  g.font = `500 56px ${FONT_HAND}`; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = note ? "#2b3a67" : "rgba(43,58,103,.35)";
  const lines = note ? clampLines(g, note.split("\n").flatMap(p => wrap(g, p, R - L)), R - L, 9) : wrap(g, "Your message to guests appears here.", R - L);
  const lh = 74, top = Math.max(420, (TH - lines.length * lh) / 2);
  lines.forEach((l, i) => g.fillText(l, L, top + i * lh));
  if (d.back.hosts) { g.font = `600 58px ${FONT_HAND}`; g.fillStyle = "#2b3a67"; g.textAlign = "right"; g.fillText("— " + d.back.hosts, R, Math.min(TH - 170, top + lines.length * lh + 90)); }
}

/* inside, right page: the event details */
export function paintInsideRight(g, d, A) {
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
  const rows = [["When", d.back.when], ["Where", d.back.where], ["Hosted by", d.back.hosts], ["Dress code", d.back.dress]];
  const top = 640, rh = 165;
  g.strokeStyle = "rgba(20,17,16,.18)"; g.lineWidth = 2; g.beginPath();
  for (let i = 0; i <= 2; i++) { g.moveTo(L, top + i * rh); g.lineTo(R, top + i * rh); }
  g.moveTo(mid, top); g.lineTo(mid, top + 2 * rh); g.stroke();
  rows.forEach(([k, v], i) => {
    const x = i % 2 ? mid + 28 : L, y = top + Math.floor(i / 2) * rh + 48, w = i % 2 ? R - mid - 28 : mid - L - 28;
    label(g, k, x, y);
    g.font = `600 30px ${FONT_SANS}`; g.fillStyle = v ? "#212121" : "#bdbdbd"; g.textAlign = "left";
    clampLines(g, wrap(g, v || "—", w), w, 2).forEach((l, j) => g.fillText(l, x, y + 48 + j * 36));
  });
  g.font = `500 22px ${FONT_SANS}`; g.fillStyle = "#757575"; g.textAlign = "left"; g.fillText("Memories collected with KLIK", L, TH - 120);
}

/* outside back */
export function paintBack(g, d, A) {
  paper(g, d, A);
  if (A.logo) { const w = 240; g.drawImage(A.logo, (TW - w) / 2, TH / 2 - 60, w, w * 65 / 211); }
  g.textAlign = "center"; label(g, "Memories collected with KLIK", TW / 2, TH - 130, "center");
  if (d.theme.name) label(g, d.theme.name + " edition", TW / 2, TH / 2 + 80, "center");
}

/* ---------- geometry ---------- */
function cardShape() {
  const s = new THREE.Shape(), x = -CW / 2, y = -CH / 2;
  s.moveTo(x + RAD, y); s.lineTo(x + CW - RAD, y); s.quadraticCurveTo(x + CW, y, x + CW, y + RAD);
  s.lineTo(x + CW, y + CH - RAD); s.quadraticCurveTo(x + CW, y + CH, x + CW - RAD, y + CH);
  s.lineTo(x + RAD, y + CH); s.quadraticCurveTo(x, y + CH, x, y + CH - RAD);
  s.lineTo(x, y + RAD); s.quadraticCurveTo(x, y, x + RAD, y); return s;
}
function faceGeometry(shape) {
  const g = new THREE.ShapeGeometry(shape, 12), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + CW / 2) / CW, (p.getY(i) + CH / 2) / CH);
  return g;
}
function shadowTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, "rgba(0,0,0,.55)"); gr.addColorStop(.55, "rgba(0,0,0,.2)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function webglAvailable() {
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; }
}

/* ---------- scene ---------- */
// Two leaves glued at the left edge: the cover (outside = cover art, inside = note)
// and the base (inside = details, outside = back). Opening swings the cover around the hinge.
const LEAF = 0.045, OPEN_DEG = 166;
const VIEWS = { cover: [0, 0, 0], inside: [0, 2, 1], side: [-80, 10, 0], back: [180, 0, 0] };

export async function createCardScene(stage, opts = {}) {
  if (!webglAvailable()) throw new Error("WebGL unavailable");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const el = renderer.domElement; el.className = "nw-gl"; el.setAttribute("aria-hidden", "true");
  stage.appendChild(el);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d0c2, 2.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(3, 4, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0xfff3e0, 0.6); rim.position.set(-6, 2, -4); scene.add(rim);

  const mk = () => { const c = document.createElement("canvas"); c.width = TW; c.height = TH; return c; };
  const C = { cover: mk(), inL: mk(), inR: mk(), back: mk() }, work = mk(), prev = mk();
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
  const T = Object.fromEntries(Object.entries(C).map(([k, c]) => [k, tex(c)]));

  const shape = cardShape(), faceG = faceGeometry(shape);
  const sideG = new THREE.ExtrudeGeometry(shape, { depth: LEAF, bevelEnabled: false, curveSegments: 12 }); sideG.translate(0, 0, -LEAF / 2);
  const paperMat = map => new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0 });
  const M = Object.fromEntries(Object.entries(T).map(([k, t]) => [k, paperMat(t)]));
  const edgeM = new THREE.MeshStandardMaterial({ color: 0xf1ede6, roughness: 0.95, metalness: 0 });
  const leaf = (front, back) => {
    const g = new THREE.Group(), f = new THREE.Mesh(faceG, front), b = new THREE.Mesh(faceG, back);
    f.position.z = LEAF / 2 + 0.001; b.rotation.y = Math.PI; b.position.z = -LEAF / 2 - 0.001;
    g.add(new THREE.Mesh(sideG, [edgeM, edgeM]), f, b); return g;
  };
  const base = leaf(M.inR, M.back); base.position.z = -LEAF / 2 - 0.003;
  const hinge = new THREE.Group(); hinge.position.set(-CW / 2, 0, 0);
  const cover = leaf(M.cover, M.inL); cover.position.set(CW / 2, 0, LEAF / 2 + 0.003); hinge.add(cover);
  const card = new THREE.Group(); card.add(base, hinge);
  const pivot = new THREE.Group(); pivot.add(card); scene.add(pivot);
  const shadowT = shadowTexture();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowT, transparent: true, depthWrite: false, opacity: 0 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -CH / 2 - 0.55; scene.add(shadow);

  const ini = opts.initial || { yaw: -14, pitch: 4, zoom: 1, open: 0 };
  const s = { yaw: ini.yaw, pitch: ini.pitch, tYaw: ini.yaw, tPitch: ini.pitch, vYaw: 0, vPitch: 0, zoom: ini.zoom, tZoom: ini.zoom, open: ini.open || 0, tOpen: ini.open || 0,
    hx: 0, hy: 0, hover: false, k: .16, idle: 1, lastAct: 0, t0: performance.now(), view: "", hyS: 0, hpS: 0 };
  let design = null, fade = null, edgeTarget = new THREE.Color(0xf1ede6), disposed = false, raf = 0;

  let fitH = 20, fitW = 20;
  const resize = () => {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    fitH = (CH * 1.14 / 2) / t; fitW = (CW * 1.24 / 2) / (t * camera.aspect);
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize); ro.observe(stage); resize();
  let onScreen = true; const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }); io.observe(stage);

  /* painting */
  const g2 = c => c.getContext("2d");
  const loadAssets = async d => { const [paperImg, ill, st, logo] = await Promise.all([loadImg(opts.paperSrc), loadImg(d.illus), loadImg(d.theme.swatch), loadImg(opts.logoSrc)]); return { paper: paperImg, ill, stamp: st, logo }; };
  const keys = {
    cover: d => JSON.stringify([d.title, d.date, d.theme, d.illus]),
    inL: d => JSON.stringify([d.back.note, d.back.hosts, d.theme]),
    inR: d => JSON.stringify([d.title, d.back, d.theme]),
    back: d => JSON.stringify([d.theme]),
  };
  const painters = { cover: paintFront, inL: paintInsideLeft, inR: paintInsideRight, back: paintBack };
  let seq = 0;
  async function setDesign(d) {
    const my = ++seq, old = design; design = d;
    const A = await loadAssets(d); if (my !== seq || disposed) return;
    for (const k of Object.keys(C)) {
      if (old && keys[k](old) === keys[k](d)) continue;
      if (k === "cover") {
        const restyled = old && JSON.stringify([old.theme, old.illus]) !== JSON.stringify([d.theme, d.illus]);
        paintFront(g2(work), d, A);
        if (restyled && !reduce) { g2(prev).clearRect(0, 0, TW, TH); g2(prev).drawImage(C.cover, 0, 0); fade = { t0: performance.now(), dur: 420 }; }
        else if (!fade) { g2(C.cover).drawImage(work, 0, 0); T.cover.needsUpdate = true; }
      } else { painters[k](g2(C[k]), d, A); T[k].needsUpdate = true; }
    }
    edgeTarget = new THREE.Color(d.theme.color ? mixHex(d.theme.color, "#f4f1ea", 0.5) : "#2b2b2b");
  }

  /* interaction */
  const act = () => { s.lastAct = performance.now(); };
  const pointers = new Map(); let drag = null, pinch = null;
  const onDown = e => {
    if (e.button > 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); stage.setPointerCapture?.(e.pointerId); act();
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: s.tZoom }; drag = null; return; }
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), mouse: e.pointerType === "mouse" }; s.k = .22; s.vYaw = s.vPitch = 0; stage.classList.add("drag");
  };
  const onMove = e => {
    const r = stage.getBoundingClientRect();
    if (e.pointerType === "mouse") { s.hx = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1); s.hy = clamp((e.clientY - r.top) / r.height * 2 - 1, -1, 1); s.hover = true; }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; s.tZoom = clamp(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / (pinch.d || 1), ZOOM_MIN, ZOOM_MAX); act(); return; }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now(), k = 16 / Math.max(16, now - drag.t);
    s.tYaw += dx * .5; s.vYaw = dx * .5 * k;
    if (drag.mouse || Math.abs(dy) > Math.abs(dx)) { s.tPitch = clamp(s.tPitch - dy * .35, -PITCH_MAX, PITCH_MAX); s.vPitch = -dy * .35 * k; }
    drag.x = e.clientX; drag.y = e.clientY; drag.t = now; act();
  };
  const onUp = e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null; if (drag && !pointers.size) { drag = null; stage.classList.remove("drag"); if (reduce) s.vYaw = s.vPitch = 0; } };
  const onLeave = () => { s.hover = false; };
  const onWheel = e => { e.preventDefault(); s.tZoom = clamp(s.tZoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), ZOOM_MIN, ZOOM_MAX); act(); };
  const onKey = e => {
    const k = e.key; let used = true;
    if (k === "ArrowLeft") turnBy(-20, 0); else if (k === "ArrowRight") turnBy(20, 0);
    else if (k === "ArrowUp") turnBy(0, 12); else if (k === "ArrowDown") turnBy(0, -12);
    else if (k === "+" || k === "=") zoomBy(1.15); else if (k === "-") zoomBy(1 / 1.15);
    else if (k === "0") reset(); else if (k === "o") setOpen(s.tOpen < .5);
    else if (k === "c") view("cover"); else if (k === "i") view("inside"); else if (k === "b") view("back");
    else used = false;
    if (used) e.preventDefault();
  };
  stage.addEventListener("pointerdown", onDown); stage.addEventListener("pointermove", onMove);
  stage.addEventListener("pointerup", onUp); stage.addEventListener("pointercancel", onUp); stage.addEventListener("pointerleave", onLeave);
  stage.addEventListener("wheel", onWheel, { passive: false }); stage.addEventListener("keydown", onKey);
  stage.addEventListener("dblclick", () => reset());

  /* commands */
  function turnTo(yaw, pitch) {
    s.tYaw = Math.round((s.yaw - yaw) / 360) * 360 + yaw; s.tPitch = clamp(pitch, -PITCH_MAX, PITCH_MAX);
    s.vYaw = s.vPitch = 0; s.k = .085; act();
    if (reduce) { s.yaw = s.tYaw; s.pitch = s.tPitch; }
  }
  function setOpen(o) { s.tOpen = o ? 1 : 0; act(); if (reduce) s.open = s.tOpen; }
  function turnBy(dy, dp) { s.tYaw += dy; s.tPitch = clamp(s.tPitch + dp, -PITCH_MAX, PITCH_MAX); s.vYaw = s.vPitch = 0; s.k = .12; act(); }
  function view(name) { const v = VIEWS[name]; if (!v) return; setOpen(!!v[2]); turnTo(v[0], v[1]); }
  function zoomBy(f) { s.tZoom = clamp(s.tZoom * f, ZOOM_MIN, ZOOM_MAX); act(); }
  function reset() { turnTo(0, 0); s.tZoom = 1; }

  /* frame loop */
  const last = { t: performance.now() };
  const easeIO = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function frameLoop(now) {
    if (disposed) return;
    if (!stage.isConnected) { dispose(); return; }
    raf = requestAnimationFrame(frameLoop);
    if (document.hidden || !onScreen) { last.t = now; return; }
    const dt = Math.min(64, now - last.t) / 16.67; last.t = now;
    if (!drag && !pinch && (Math.abs(s.vYaw) > .02 || Math.abs(s.vPitch) > .02)) { s.tYaw += s.vYaw * dt; s.tPitch = clamp(s.tPitch + s.vPitch * dt, -PITCH_MAX, PITCH_MAX); s.vYaw *= Math.pow(.93, dt); s.vPitch *= Math.pow(.88, dt); }
    const k = 1 - Math.pow(1 - s.k, dt);
    s.yaw += (s.tYaw - s.yaw) * k; s.pitch += (s.tPitch - s.pitch) * k; s.zoom += (s.tZoom - s.zoom) * (1 - Math.pow(.86, dt));
    if (!drag && Math.abs(s.tYaw - s.yaw) < .5) s.k = .16;
    // the cover opens at a steady pace (about 0.9s end to end)
    if (s.open !== s.tOpen) { const step = 0.018 * dt; s.open = s.tOpen > s.open ? Math.min(s.tOpen, s.open + step) : Math.max(s.tOpen, s.open - step); }
    const o = easeIO(s.open);
    hinge.rotation.y = -THREE.MathUtils.degToRad(OPEN_DEG) * o;
    hinge.position.z = 0.02 * Math.sin(Math.PI * o);           // lift the cover a hair while it swings
    card.position.x = CW / 2 * o;                              // keep the open spread centred
    const quiet = now - s.lastAct > 2200 && !drag;
    s.idle += ((quiet ? 1 : 0) - s.idle) * .03 * dt;
    const hov = !reduce && s.hover && !drag && !coarse ? 1 : 0;
    s.hyS += ((hov ? s.hx * 8 : 0) - s.hyS) * .08 * dt; s.hpS += ((hov ? -s.hy * 6 : 0) - s.hpS) * .08 * dt;
    const t = (now - s.t0) / 1000, idle = reduce ? 0 : s.idle;
    const enter = reduce || opts.enter === false ? 1 : ease(clamp((now - s.t0 - 80) / 1000, 0, 1));
    pivot.rotation.set(THREE.MathUtils.degToRad(s.pitch + s.hpS), THREE.MathUtils.degToRad(s.yaw + s.hyS), Math.sin(t * .7) * .008 * idle);
    pivot.position.y = -0.8 * (1 - enter) + Math.sin(t * 1.1) * 0.06 * idle;
    el.style.opacity = enter;
    const yr = THREE.MathUtils.degToRad(s.yaw + s.hyS), facing = Math.abs(Math.cos(yr));
    shadow.scale.set(CW * (0.35 + 0.95 * facing) * (1 + o * .95), 1.3 + 0.2 * (1 - facing), 1);
    shadow.position.x = Math.sin(yr) * 0.25;
    shadow.material.opacity = enter * (0.45 + 0.25 * facing) * (1 - pivot.position.y * .4);
    edgeM.color.lerp(edgeTarget, .08 * dt);
    if (fade) {
      const p = clamp((now - fade.t0) / fade.dur, 0, 1), g = g2(C.cover);
      g.globalAlpha = 1; g.drawImage(work, 0, 0); g.globalAlpha = 1 - ease(p); g.drawImage(prev, 0, 0); g.globalAlpha = 1;
      T.cover.needsUpdate = true; if (p >= 1) fade = null;
    }
    camera.position.set(0, 0, Math.max(fitH, fitW * (1 + 0.97 * o)) / s.zoom); camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    const n = ((s.yaw % 360) + 360) % 360, fr = n < 40 || n > 320, bk = n > 140 && n < 220;
    const v = fr ? (s.tOpen > .5 ? "inside" : "cover") : bk ? "back" : "side";
    if (v !== s.view) { s.view = v; opts.onView && opts.onView(v); }
  }

  function dispose() {
    if (disposed) return; disposed = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
    [faceG, sideG, shadow.geometry].forEach(x => x.dispose());
    [...Object.values(M), edgeM, shadow.material].forEach(x => x.dispose());
    [...Object.values(T), shadowT].forEach(x => x.dispose());
    renderer.dispose(); el.remove();
  }

  await opts.fontsReady;
  await setDesign(opts.design);
  s.t0 = performance.now(); raf = requestAnimationFrame(frameLoop);
  return { setDesign, turnTo, turnBy, view, setOpen, zoomBy, reset, dispose, state: () => ({ yaw: s.yaw, pitch: s.pitch, zoom: s.tZoom, open: s.open }) };
}
