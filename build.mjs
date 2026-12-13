import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SK = "file:///C:/Users/dougl/.agents/skills/anatomy";
const k = await import(`${SK}/kit/iso-kit.mjs`);
const { kitScript } = await import(`${SK}/scripts/inline-kit.mjs`);

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--light") ? "light" : "dark";
const WIDTH = 980;
const HEIGHT = 420;

// ---------- the line: desengraxe, lavagem, nítrico, lavagem, anodização, lavagem, selagem ----------
const TANKS = [
  { id: "degrease", label: "DESENGRAXE", short: "desengraxe", mins: 10, color: "#e0a526", op: 0.16, heater: true },
  { id: "rinse", label: "LAVAGEM", short: "lavagem", mins: 0, color: "#3e63dd", op: 0.07, spout: true },
  { id: "nitric", label: "NÍTRICO", short: "ácido nítrico", mins: 5, color: "#ff8a3d", op: 0.17 },
  { id: "rinse", label: "LAVAGEM", short: "lavagem", mins: 0, color: "#3e63dd", op: 0.07, spout: true },
  { id: "anod", label: "ANODIZAÇÃO", short: "anodização", mins: 30, color: "#3e63dd", op: 0.17 },
  { id: "rinse", label: "LAVAGEM", short: "lavagem", mins: 0, color: "#3e63dd", op: 0.07, spout: true },
  { id: "dye", label: "PIGMENTAÇÃO", short: "pigmentação preta", mins: 30, color: "#000000", op: 0.6, heater: true },
  { id: "seal", label: "SELAGEM", short: "selagem a frio", mins: 0, color: "#3e63dd", op: 0.09 },
];
const N = TANKS.length;
const ANOD = 4, DYE = 6, SEAL = 7;
const TW = 56, TD = 56, TY = -28, TH = 60, WT = 3, LIQ = 52;
const x0Of = (i) => -254 + 64 * i;
const BAR_HALF = TW / 2 + 4;
const BASEP = { x: -274, y: -80, w: 604, d: 198, r: 8 };
const BASE_H = 10;
const RECT = { x: 266, y: -20, w: 40, d: 40, r: 3 };
const RECT_H = 30;
const RAIL_Z = 150, RAIL_Y = -62;
const BAR_DOWN = 62, BAR_UP = 118;
const PART = { x: -11, y: -1.5, w: 22, d: 3, r: 0.8 };
const SB = { x: -240, y: 76, w: 84, d: 20, r: 2 };
const Z0 = 16, UM = 1.1;

const P = k.fitProjection(
  [...k.boxCorners(BASEP, -BASE_H - 5, 0), [-270, RAIL_Y, RAIL_Z + 10], [262, RAIL_Y, RAIL_Z + 10]],
  WIDTH, HEIGHT, { pad: 10, azimuth: 66, elevation: 28 },
);
const at = (p) => k.iso(p, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (pts, style) => k.dotsSvg(pts, style);

// ---------- model (pure; also stringified into the page) ----------
const J = 1.5; // A/dm2
const KOX = 0.33; // um per (A/dm2 . min)
const ANOD_MIN = 30;
const T_FULL = KOX * J * ANOD_MIN; // 14.85 um
const SEAL_MIN = T_FULL; // 1 min per um
const DW = [3, 0.4, 2.5, 0.4, 5.5, 0.4, 5, 4.5]; // demo seconds spent in each tank
const LOW = 0.8, UP = 0.8, MV = 1.2;
let TOTAL = 0;
DW.forEach((d, i) => { TOTAL += LOW + d + UP + (i < N - 1 ? MV : 0); });
function stateAt(u) {
  const c = (x) => Math.min(1, Math.max(0, x));
  const e = (x) => { x = c(x); return x * x * (3 - 2 * x); };
  const starts = [];
  let t = 0;
  for (let j = 0; j < DW.length; j++) { starts.push(t); t += LOW + DW[j] + UP + MV; }
  let i = 0;
  for (let j = DW.length - 1; j >= 0; j--) if (u >= starts[j]) { i = j; break; }
  const lu = u - starts[i];
  const cx = (j) => -254 + 64 * j + 28;
  let lift = 1;
  if (lu < LOW) lift = 1 - e(lu / LOW);
  else if (lu < LOW + DW[i]) lift = 0;
  else lift = e((lu - LOW - DW[i]) / UP);
  const inDwell = lu > LOW && lu < LOW + DW[i];
  const pp = c((lu - LOW) / DW[i]);
  let x = cx(i);
  if (i < DW.length - 1 && lu > LOW + DW[i] + UP) x = cx(i) + (cx(i + 1) - cx(i)) * e((lu - LOW - DW[i] - UP) / MV);
  const done = i === DW.length - 1 && lu >= LOW + DW[i] + UP;
  const out = { cx: x, lift, i, inDwell, pp, min: 0, T: 0, dye: 0, seal: 0, amps: 0, done };
  if (i < 4) out.T = 0;
  else if (i === 4) out.T = KOX * J * ANOD_MIN * pp;
  else out.T = KOX * J * ANOD_MIN;
  if (i === 4 && inDwell) out.amps = J * Math.min(1, (lu - LOW) / 0.4, (LOW + DW[i] - lu) / 0.4);
  if (i >= 6) out.dye = out.T * (1 - Math.exp(-(i === 6 ? 30 * pp : 30) / 8));
  if (i === 7) out.seal = (1 - Math.exp(-3 * pp)) / (1 - Math.exp(-3));
  const mins = [10, 0, 5, 0, 30, 0, 30, KOX * J * ANOD_MIN];
  out.min = mins[i] * pp;
  out.total = mins[i];
  return out;
}

// ---------- the sample section (stringified into the page) ----------
function sectionSvg(s, dye) {
  const T = s.T, ub = UM;
  const half = 0.5 * T * ub;
  const zm = Z0 - half, zt = Z0 + half;
  const yf = SB.y + SB.d;
  const out = [];
  out.push(k.solidSvg(k.slabOf(SB, 0, zm, P, 6, 0.6), { tone: "hi" }));
  if (T > 0.05) {
    const ox = k.slabOf(SB, zm, zt - zm, P, 6, 0.3);
    out.push(k.solidSvg(ox, { tone: "mid", lit: true }));
    const q = (xa, xb, za, zb) => k.pathOf([k.iso([xa, yf, za], P), k.iso([xb, yf, za], P), k.iso([xb, yf, zb], P), k.iso([xa, yf, zb], P)], true);
    const pores = [];
    for (let px = SB.x + 6; px <= SB.x + SB.w - 5; px += 6) pores.push(q(px - 1.1, px + 1.1, zm + 0.9, zt));
    out.push(`<path d="${pores.join("")}" style="fill:var(--anatomy-shade-1);stroke:var(--anatomy-lo);stroke-width:.4"/>`);
    const dyeFrac = s.dye / T;
    if (s.dye > 0.05) {
      const dyed = [];
      for (let px = SB.x + 6; px <= SB.x + SB.w - 5; px += 6) dyed.push(q(px - 1.1, px + 1.1, Math.max(zm + 0.9, zt - s.dye * ub), zt));
      out.push(`<path d="${dyed.join("")}" style="fill:${dye};stroke:var(--anatomy-mid);stroke-width:.4"/>`);
      out.push(`<path d="${ox.top}" style="fill:${dye};fill-opacity:${(0.6 * dyeFrac).toFixed(3)};stroke:none"/>`);
    }
    if (s.seal > 0.02) {
      const sd = Math.max(0.6, s.seal * 1.0 * T * ub);
      out.push(`<path d="${q(SB.x + 1, SB.x + SB.w - 1, zt - sd, zt)}" style="fill:var(--anatomy-top);stroke:none"/>`);
      out.push(`<path d="${q(SB.x + 1, SB.x + SB.w - 1, zt - sd, zt)}" style="fill:${dye};fill-opacity:${(0.75 * dyeFrac).toFixed(2)};stroke:none"/>`);
      out.push(k.lineSvg(k.pathOf([k.iso([SB.x + 1, yf, zt - sd], P), k.iso([SB.x + SB.w - 1, yf, zt - sd], P)]), { tone: "mid" }));
    }
    out.push(k.lineSvg(k.pathOf([k.iso([SB.x + 0.5, yf, zm], P), k.iso([SB.x + SB.w - 0.5, yf, zm], P)]), { tone: "hi" }));
  }
  return out.join("");
}

// ---------- static drawing ----------
function base() {
  const out = [`<path class="iso-halo" d="${k.haloOf(BASEP, -BASE_H - 5, BASE_H, P)}"/>`];
  for (const [x, y] of k.corners(BASEP, 22).sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P))) {
    out.push(S(k.cylinder(x, y, 7, -BASE_H - 5, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.4, -BASE_H - 3.4, 3.4, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(BASEP, -BASE_H, BASE_H, P, 8, 1.4), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(BASEP, 5), 0, P), { tone: "lo" }));
  const screws = k.corners(BASEP, 11);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
  out.push(L(k.lineOnTop([-240, 40], [290, 40], 0, P), { tone: "faint" }));
  TANKS.forEach((t, i) => out.push(k.faceTextSvg(k.topMatrix([x0Of(i) + 2, 36], 0, P, "x"), t.label, { size: 3.4, tone: "mid" })));
  const strip = { x: -264, y: BASEP.y + BASEP.d - 15, w: 340, d: 7, r: 1 };
  out.push(S(k.slabOf(strip, 0, 0.6, P, 3), { tone: "lo", crease: "none" }));
  const tk = k.topTicks(strip.x + 4, strip.x + strip.w - 4, 4, 5, strip.y + 0.8, 0.6, [2, 3.6], P);
  out.push(L(tk.minor, { tone: "lo" }), L(tk.major, { tone: "mid" }));
  out.push(D([at([strip.x + 2, strip.y + 3.5, 0.6]), at([strip.x + strip.w - 2, strip.y + 3.5, 0.6])], { size: 0.45 }));
  return out.join("");
}

const DIAL = [RECT.x + 28, RECT.y + 12];
const TERM = [[RECT.x + 8, RECT.y + 12], [RECT.x + 8, RECT.y + 30]];
function rectifier() {
  const out = [];
  out.push(S(k.slabOf(RECT, 0, RECT_H, P, 6, 1), { tone: "mid" }));
  out.push(S(k.slabOf(k.insetPlan(RECT, 1), RECT_H, 3, P, 6, 0.6), { tone: "mid" }));
  const top = RECT_H + 3;
  out.push(L(k.planOutline(k.insetPlan(RECT, 4), top, P), { tone: "faint" }));
  out.push(S(k.cylinder(DIAL[0], DIAL[1], 8, top, 2, P, 40, 0.4), { tone: "hi" }));
  out.push(L(k.ring(DIAL[0], DIAL[1], 6.4, top + 2, P, 40), { tone: "lo" }));
  const tk = k.radialTicks(DIAL[0], DIAL[1], 6.2, 30, 5, top + 2, [0.9, 1.9], P, -Math.PI * 0.75, Math.PI * 1.5);
  out.push(L(tk.minor, { tone: "lo" }), L(tk.major, { tone: "mid" }));
  out.push(L(k.ring(DIAL[0], DIAL[1], 1.1, top + 2, P, 12), { tone: "mid" }));
  const knob = [RECT.x + 28, RECT.y + 30];
  out.push(S(k.cylinder(knob[0], knob[1], 4.4, top, 3.6, P, 28), { tone: "mid" }));
  out.push(L(k.knurl(knob[0], knob[1], 4.4, top, top + 3.6, 28, P), { tone: "lo" }));
  out.push(L(k.lineOnTop([knob[0], knob[1]], [knob[0] + 4.4, knob[1] - 1], top + 3.6, P), { tone: "hi" }));
  for (const [tx, ty] of TERM) out.push(S(k.cylinder(tx, ty, 2, top, 4, P, 16), { tone: "mid" }));
  out.push(D(TERM.map(([tx, ty]) => at([tx, ty, top + 4])), { size: 0.6, tone: "hi" }));
  const ledp = at([RECT.x + 16, RECT.y + 36, top]);
  out.push(`<circle data-part="led" cx="${ledp[0].toFixed(1)}" cy="${ledp[1].toFixed(1)}" r="1.5" class="iso-wire-end" style="stroke:var(--anatomy-lo)"/>`);
  out.push(D(k.corners(RECT, 4).map(([x, y]) => at([x, y, top])), { size: 0.4 }));
  return out.join("");
}
const needleAt = (amps) => {
  const top = RECT_H + 5;
  const a = -Math.PI * 0.75 + (amps / 1.5) * Math.PI * 1.5;
  return k.lineOnTop([DIAL[0], DIAL[1]], [DIAL[0] + Math.sin(a) * 6, DIAL[1] - Math.cos(a) * 6], top + 0.1, P);
};

function rail() {
  const out = [];
  for (const x of [-268, 260]) {
    out.push(S(k.cylinder(x, RAIL_Y, 7, 0, 3, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, RAIL_Y, 4, 3, RAIL_Z - 3, P, 28, 0.4), { tone: "mid" }));
    out.push(L([40, 90].map((z) => k.sideArc(x, RAIL_Y, 4, z, P, 14)).join(""), { tone: "faint" }));
  }
  const bar = { x: -274, y: RAIL_Y - 4, w: 540, d: 8, r: 1.5 };
  out.push(S(k.slabOf(bar, RAIL_Z - 4, 8, P, 4, 0.5), { tone: "mid" }));
  out.push(L(k.lineOnTop([bar.x, RAIL_Y], [bar.x + bar.w, RAIL_Y], RAIL_Z + 4, P), { tone: "faint" }));
  out.push(D([-262, 254].map((x) => at([x, RAIL_Y, RAIL_Z + 4])), { size: 0.45 }));
  return out.join("");
}

function tankBack(i) {
  const t = TANKS[i];
  const x0 = x0Of(i);
  const out = [`<path class="iso-halo" d="${k.haloOf({ x: x0, y: TY, w: TW, d: TD, r: 2 }, 0, 3, P)}" style="filter:blur(5px)"/>`];
  out.push(S(k.slabOf({ x: x0, y: TY, w: TW, d: TD, r: 1.5 }, 0, 3, P, 4, 0.4), { tone: "mid" }));
  out.push(S(k.slabOf({ x: x0, y: TY + WT, w: WT, d: TD - WT, r: 0 }, 0, TH, P, 2, 0.5), { tone: "mid" }));
  out.push(S(k.slabOf({ x: x0, y: TY, w: TW, d: WT, r: 0 }, 0, TH, P, 2, 0.5), { tone: "mid" }));
  out.push(D([0.25, 0.75].map((f) => at([x0 + TW * f, TY + WT / 2, TH])), { size: 0.4 }));
  out.push(S(k.slabOf({ x: x0 - 1, y: -5, w: WT + 2, d: 10, r: 1 }, TH, 2, P, 3, 0.3), { tone: "lo" }));
  const right = { x: x0 + TW - WT - 1, y: -5, w: WT + 2, d: 10, r: 1 };
  if (i === ANOD) {
    out.push(S(k.slabOf(right, TH, 2, P, 3, 0.3), { tone: "hi" }));
    out.push(S(k.slabOf({ x: x0 + WT, y: TY, w: TW - 2 * WT, d: 6, r: 0.8 }, TH, 3, P, 3, 0.4), { tone: "hi" }));
    for (const px of [x0 + 6, x0 + TW - 24]) out.push(S(k.slabOf({ x: px, y: TY + 4, w: 18, d: 2, r: 0.4 }, 8, TH - 8, P, 2, 0.2), { tone: "mid", crease: "none" }));
    out.push(D([at([x0 + 6, TY + 3, TH + 3]), at([x0 + TW - 6, TY + 3, TH + 3])], { size: 0.45, tone: "hi" }));
  } else out.push(S(k.slabOf(right, TH, 2, P, 3, 0.3), { tone: "lo" }));
  if (t.heater) {
    out.push(S(k.cylinder(x0 + 10, TY + 8, 2.4, 6, TH - 6, P, 20), { tone: "mid" }));
    out.push(S(k.cylinder(x0 + 10, TY + 8, 3.2, TH, 2.4, P, 20), { tone: "mid" }));
    out.push(L(k.sideArc(x0 + 10, TY + 8, 2.4, 22, P, 12) + k.sideArc(x0 + 10, TY + 8, 2.4, 40, P, 12), { tone: "faint" }));
  }
  if (t.spout) {
    const sx = x0 + TW - 12;
    out.push(S(k.cylinder(sx, TY + 1.5, 2, TH, 12, P, 16), { tone: "mid" }));
    out.push(S(k.cylinder(sx, TY + 1.5, 2.8, TH + 12, 2, P, 16), { tone: "mid" }));
    out.push(L(k.sideArc(sx, TY + 1.5, 2, TH + 6, P, 10), { tone: "faint" }));
  }
  return out.join("");
}

function liquidOf(i) {
  const x0 = x0Of(i);
  const liq = k.slabOf({ x: x0 + WT, y: TY + WT, w: TW - WT, d: TD - WT, r: 0 }, 3, LIQ - 3, P, 2);
  return `<g><path d="${liq.fill}" data-fill="liq${i}" style="stroke:none;fill:${TANKS[i].color};fill-opacity:${TANKS[i].op}"/><path class="iso-line" data-tone="mid" d="${liq.outline}"/><path class="iso-line" data-tone="faint" d="${k.planOutline({ x: x0 + WT + 1.5, y: TY + WT + 1.5, w: TW - WT - 3, d: TD - WT - 3, r: 0 }, LIQ, P, 2)}"/></g>`;
}

function rack() {
  // gancheira: barra, cinco varetas e duas peças pequenas em cada uma (blocos e buchas)
  const out = [];
  const fills = [];
  [-24, -12, 0, 12, 24].forEach((x, n) => {
    const low = n % 2 ? -40 : -44;
    out.push(S(k.cylinder(x, 0, 0.9, low - 2, -low + 2, P, 10), { tone: "mid", crease: "none" }));
    [[-18 - (n % 3) * 2, 13], [low, 14]].forEach(([z, h], m) => {
      const block = (n + m) % 2 === 0;
      const p = block ? k.slabOf({ x: x - 4, y: -3, w: 8, d: 6, r: 1 }, z, h, P, 3, 0.4) : k.cylinder(x, 0, 3.8, z, h, P, 20, 0.4);
      out.push(S(p, { tone: "hi" }));
      fills.push(p.fill);
      out.push(D([at([x, 0, z + h - 2.5])], { size: 0.5, tone: "mid" }));
      if (!block) out.push(L(k.sideArc(x, 0, 3.8, z + h - 3, P, 14), { tone: "faint" }));
    });
  });
  out.push(`<path data-part="tint" d="${fills.join("")}" style="stroke:none;fill:#000;fill-opacity:0"/>`);
  out.push(S(k.slabOf({ x: -BAR_HALF, y: -2.2, w: BAR_HALF * 2, d: 4.4, r: 1 }, 0, 3, P, 3, 0.4), { tone: "mid" }));
  out.push(D([-BAR_HALF + 4, BAR_HALF - 4].map((x) => at([x, 0, 3])), { size: 0.4 }));
  return out.join("");
}
function carrierStatic() {
  const arm = { x: -3.5, y: RAIL_Y - 4, w: 7, d: -RAIL_Y + 4 + 3, r: 1.4 };
  const out = [`<g data-part="rod"></g>`, `<g data-part="rack">${rack()}</g>`];
  out.push(S(k.slabOf(arm, RAIL_Z - 12, 5, P, 4, 0.5), { tone: "mid" }));
  out.push(D([at([0, -2, RAIL_Z - 7]), at([0, RAIL_Y + 6, RAIL_Z - 7])], { size: 0.45 }));
  const car = { x: -15, y: RAIL_Y - 8, w: 30, d: 16, r: 2 };
  out.push(S(k.slabOf(car, RAIL_Z - 14, 21, P, 4, 0.6), { tone: "mid" }));
  out.push(L(k.lineOnTop([car.x, RAIL_Y], [car.x + car.w, RAIL_Y], RAIL_Z + 7, P), { tone: "faint" }));
  out.push(D([-9, 9].flatMap((x) => [RAIL_Y - 6, RAIL_Y + 6].map((y) => at([x, y, RAIL_Z + 7]))), { size: 0.4 }));
  return out.join("");
}
const rodAt = (barZ) => k.solidSvg(k.cylinder(0, 0, 1.8, barZ + 3, RAIL_Z - 12 - barZ - 3, P, 16), { tone: "mid", crease: "none" });

function bench() {
  const out = [];
  out.push(`<path class="iso-halo" d="${k.haloOf(SB, 0, 8, P)}" style="filter:blur(5px)"/>`);
  out.push(`<g data-part="section">${sectionSvg({ T: 0, seal: 0, dye: 0 }, "#000")}</g>`);
  const rx = SB.x - 10, ry = SB.y + SB.d - 3;
  out.push(S(k.slabOf({ x: rx, y: ry, w: 4, d: 3, r: 0.6 }, 0, 34, P, 2, 0.3), { tone: "mid", crease: "none" }));
  const ticks = [];
  for (let j = -3; j <= 3; j++) {
    const z = Z0 + j * 5 * UM;
    ticks.push(k.pathOf([k.iso([rx, ry + 3, z], P), k.iso([rx + (j === 0 ? 4 : 2.4), ry + 3, z], P)]));
  }
  out.push(L(ticks.join(""), { tone: "mid" }));
  out.push(k.faceTextSvg(k.topMatrix([SB.x + 6, SB.y + SB.d + 6], 0, P, "x"), "CORTE DA CAMADA ANÓDICA (5 µm por marca)", { size: 3.1, tone: "lo" }));
  return out.join("");
}

function steam() {
  const x0 = x0Of(SEAL);
  return [0.25, 0.5, 0.75].map((f, i) => {
    const x = x0 + TW * f, y = -4 + i * 6;
    const pts = [0, 1, 2, 3, 4, 5].map((s) => at([x + Math.sin(s * 1.3 + i * 2) * 3, y, LIQ + 3 + s * 7]));
    return `<path data-part="steam" class="iso-line" data-tone="mid" d="${k.pathOf(pts)}" style="stroke-dasharray:1.5 4;opacity:0"/>`;
  }).join("");
}

// ---------- assemble ----------
const body = [base(), rail(), rectifier(), `<path data-part="needle" class="iso-line" data-tone="lit" data-free="start" d="${needleAt(0)}" style="stroke-width:1"/>`];
for (let i = 0; i < N; i++) {
  body.push(tankBack(i));
  body.push(i === 0 ? `<g data-slot="0"><g data-part="carrier">${carrierStatic()}</g></g>` : `<g data-slot="${i}"></g>`);
  body.push(liquidOf(i));
  if (i === ANOD) body.push(`<g data-part="bubbles"></g>`);
}
// wires from the rectifier: + to the anode contact (right rim), - to the cathode bar
const aX = x0Of(ANOD) + TW - 2;
body.push(k.wireSvg(at([TERM[0][0], TERM[0][1], RECT_H + 7]), at([aX, 0, TH + 2]), { via: [at([TERM[0][0], TERM[0][1], 78]), at([aX, TERM[0][1], 78])], tone: "hi" }));
body.push(k.wireSvg(at([TERM[1][0], TERM[1][1], RECT_H + 7]), at([x0Of(ANOD) + TW - 8, TY + 3, TH + 3]), { via: [at([TERM[1][0], TERM[1][1], 94]), at([x0Of(ANOD) + TW - 8, TERM[1][1], 94])], tone: "mid" }));
body.push(bench());

const svg = k.figureSvg({
  width: WIDTH, height: HEIGHT,
  label: "Linha de anodização protetiva: desengraxe, lavagem, ácido nítrico, lavagem, anodização com retificador, lavagem e selagem, com a peça de alumínio levada por uma ponte rolante e um corte ampliado da camada anódica.",
  body,
});

const live = `
const P = ${JSON.stringify(P)};
const k = { slabOf, solidSvg, pathOf, iso, lineSvg };
const SB = ${JSON.stringify(SB)}, Z0 = ${Z0}, UM = ${UM};
const BAR_DOWN = ${BAR_DOWN}, BAR_UP = ${BAR_UP}, J = ${J}, KOX = ${KOX}, ANOD_MIN = ${ANOD_MIN};
const DW = ${JSON.stringify(DW)}, LOW = ${LOW}, UP = ${UP}, MV = ${MV}, TOTAL = ${TOTAL};
const TANKS = ${JSON.stringify(TANKS.map((t) => ({ id: t.id, short: t.short })))};
const x0s = ${JSON.stringify(TANKS.map((_, i) => x0Of(i)))}, TW = ${TW}, TY = ${TY}, LIQ = ${LIQ}, TH = ${TH}, RAIL_Z = ${RAIL_Z}, ANOD = ${ANOD}, SEAL = ${SEAL};
const RECT = ${JSON.stringify(RECT)}, RECT_H = ${RECT_H}, DIAL = ${JSON.stringify(DIAL)};
const BAR_HALF = ${BAR_HALF};
const stateAt = ${stateAt.toString()};
const sectionSvg = ${sectionSvg.toString()};
const needleAt = ${needleAt.toString().replace("k.lineOnTop", "lineOnTop")};
const rodAt = ${rodAt.toString().replace("k.solidSvg", "solidSvg").replace("k.cylinder", "cylinder")};
const stage = document.querySelector(".iso-stage");
const svg = stage.querySelector("svg");
const q = (s) => svg.querySelector(s);
const carrier = q('[data-part="carrier"]'), rack = q('[data-part="rack"]'), rod = q('[data-part="rod"]');
const tint = q('[data-part="tint"]'), section = q('[data-part="section"]'), needle = q('[data-part="needle"]'), bubbles = q('[data-part="bubbles"]');
const steam = svg.querySelectorAll('[data-part="steam"]'), led = q('[data-part="led"]');
const slots = TANKS.map((_, i) => q('[data-slot="' + i + '"]'));
const readout = document.querySelector("[data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const END = TOTAL + 0.05;
let u = still.matches ? END : 0, scrub = null, last = 0, frame = 0, visible = false, touring = !still.matches, idle = 0, clock = 0;
const fmt = (v, d = 1) => v.toFixed(d).replace(".", ",");
function textOf(s) {
  const t = TANKS[s.i];
  if (s.done) return "peça pronta · óxido " + fmt(s.T) + " µm · selada";
  if (!s.inDwell) return (s.i === 0 && u < LOW ? "peça de alumínio nua" : "transferência da peça") + " · óxido " + fmt(s.T) + " µm";
  if (t.id === "rinse") return "lavagem rápida: entra e sai do tanque, sem arraste para o próximo banho";
  if (t.id === "anod") return "anodização · 17 V · " + fmt(J) + " A/dm² · " + Math.round(s.min) + " de 30 min · óxido " + fmt(s.T) + " µm";
  if (t.id === "dye") return "pigmentação preta · 55 °C · " + Math.round(s.min) + " de 30 min · corante a " + fmt(s.dye) + " de " + fmt(s.T) + " µm";
  if (t.id === "seal") return "selagem a frio · ~25 °C · " + fmt(s.min) + " de " + fmt(s.total) + " min (1 min por µm) · poros " + Math.round(s.seal * 100) + " % fechados";
  return t.short + " · " + Math.round(s.min) + " de " + s.total + " min";
}
function draw() {
  const s = stateAt(u);
  const barZ = BAR_DOWN + (BAR_UP - BAR_DOWN) * s.lift;
  carrier.setAttribute("transform", translateAlong(P, [s.cx, 0, 0]));
  rack.setAttribute("transform", translateAlong(P, [0, 0, barZ]));
  let slot = 0;
  for (let i = 0; i < x0s.length; i++) if (s.cx + BAR_HALF >= x0s[i] - 1) slot = i;
  if (carrier.parentNode !== slots[slot]) slots[slot].appendChild(carrier);
  rod.innerHTML = rodAt(barZ);
  section.innerHTML = sectionSvg(s, "#000");
  tint.style.fillOpacity = (0.8 * (s.T > 0 ? s.dye / s.T : 0)).toFixed(3);
  needle.setAttribute("d", needleAt(s.amps));
  led.style.stroke = s.amps > 0.1 ? "var(--anatomy-lit)" : "var(--anatomy-lo)";
  led.style.fill = s.amps > 0.1 ? "var(--anatomy-lit)" : "var(--anatomy-paper)";
  let b = "";
  if (s.amps > 0.05) {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const ph = (u * 0.9 + i * 0.37) % 1;
      const cathode = i % 2 ? x0s[ANOD] + 8 + (i % 7) * 2 : x0s[ANOD] + TW - 24 + (i % 5) * 3;
      pts.push([...iso([cathode + Math.sin(ph * 9 + i) * 1.2, TY + 8 + (i % 3) * 3, 6 + ph * (LIQ - 8)], P), Math.min(1, s.amps) * (1 - ph * 0.7)]);
    }
    b = dotsSvg(pts, { size: 0.8, tone: "hi" });
  }
  if (bubbles.dataset.b !== b) { bubbles.innerHTML = b; bubbles.dataset.b = b; }
  const heat = s.i === SEAL && s.inDwell ? Math.min(1, s.pp * 6) : s.i === SEAL ? (s.done ? 0.4 : 0) : 0;
  steam.forEach((el, i) => { el.style.opacity = (0.55 * heat).toFixed(2); el.style.strokeDashoffset = String(-(u * 9 + i * 5).toFixed(1)); });
  const text = textOf(s);
  if (readout.textContent !== text) readout.textContent = text;
  stage.setAttribute("aria-valuenow", String(Math.round((u / END) * 100)));
  stage.setAttribute("aria-valuetext", text);
}
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
  last = now;
  if (touring) { clock += dt; u = clock % (TOTAL + 1.5); if (u > END) u = END; }
  else if (scrub !== null) u += (scrub - u) * (1 - Math.exp(-dt / 0.12));
  draw();
  frame = visible && (touring || (scrub !== null && Math.abs(scrub - u) > 0.003)) ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } };
const steer = (to) => { touring = false; scrub = Math.min(END, Math.max(0, to)); clearTimeout(idle); idle = setTimeout(() => { if (still.matches) return; touring = true; clock = u; run(); }, 4200); run(); };
new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(stage);
stage.addEventListener("pointermove", (ev) => {
  const r = svg.getBoundingClientRect();
  steer(Math.min(1, Math.max(0, ((ev.clientX - r.left) / r.width - 0.08) / 0.84)) * END);
});
stage.style.touchAction = "pan-y";
stage.addEventListener("pointerleave", () => { if (scrub !== null) steer(scrub); });
stage.addEventListener("keydown", (ev) => {
  let to = null;
  if (ev.key === "ArrowRight" || ev.key === "ArrowUp") to = (scrub ?? u) + 1;
  if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") to = (scrub ?? u) - 1;
  if (ev.key === "Home") to = 0;
  if (ev.key === "End") to = END;
  if (to === null) return;
  ev.preventDefault();
  steer(to);
});
draw();
`;

const page = k.plateHtml({
  fig: "Fig 1",
  title: "Anodização preta: linha completa",
  hint: "Passe o mouse ou arraste",
  readout: "peça de alumínio nua",
  keys: [
    { mark: "lit", label: "Camada de óxido (Al₂O₃) crescendo da peça" },
    { mark: "raised", label: "Alumínio base, ponte rolante e tanques" },
  ],
  caption:
    "A gancheira leva 10 peças pequenas. Sequência da linha: desengraxe 10 min, lavagem, ácido nítrico 5 min, lavagem, anodização 30 min (≈1,5 A/dm², ≈0,33 µm por A/dm²·min, ou seja ≈14,9 µm), lavagem, pigmentação preta 30 min (o corante enche os poros de cima para baixo) e selagem a frio (temperatura ambiente, sem aquecimento) por 1 min para cada µm de camada (≈15 min), que fecha os poros e prende o preto. Cada lavagem é rápida (só mergulhar e retirar) e evita o arraste de líquido para o banho seguinte.",
  body: `<div class="iso-stage" tabindex="0" role="slider" aria-label="Processo de anodização: setas avançam e recuam a peça pela linha" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${svg}</div>`,
});
const name = theme === "light" ? "anodizacao-light.html" : "anodizacao.html";
writeFileSync(join(HERE, name), k.pageHtml({ title: "Linha de anodização protetiva", theme, body: page, script: kitScript() + live, width: 980 }).replace('<html lang="en">', '<html lang="pt-BR">'));
console.log("wrote", name);
