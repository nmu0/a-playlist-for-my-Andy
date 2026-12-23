/* Draws everything you see behind the buttons: three landscapes and the record player,
   all built out of 8x8 letters. The player script talks to it through window.Scene. */
window.Scene = (() => {
  "use strict";
  const canvas = document.getElementById("art"), ctx = canvas.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

  // ---- letters
  const GL = {};
  for (const ch in GLYPHS) GL[ch] = Uint8Array.from({ length: 8 }, (_, i) => parseInt(GLYPHS[ch].substr(i * 2, 2), 16));
  const ramp = s => [...s].map(c => GL[c]);
  // darkest to brightest, per material
  const RAMPS = [
    ramp("  ..::::++++**"),        // 0 sky
    ramp(".:/+*?X%&SSK@@#E#E"),    // 1 snow and rock
    ramp(".--~~==~~=="),           // 2 river
    ramp(".:^^A^AAA&A*"),          // 3 firs
    ramp(".:-~~=+?%S&S%@S#E#"),    // 4 sand
    ramp("...::::::++++**"),       // 5 open water
    ramp(".:((/)({}S)(%&S8@@"),    // 6 kelp
    ramp(".:,;+*%&8%@"),           // 7 rocks and sea floor
    ramp("..::--=+=*%XX%#S#@#E"),  // 8 record player
    ramp("..:::--==+*o*%#@")       // 9 vinyl
  ];
  const SCRAMBLE = ramp("/?X%&SK@#E*+=");

  // ---- the three places
  const PLACES = [
    { key: "m", ground: [5, 10, 24],  css: { ground: "#050a18", accent: "#f6d98c", ink: "#f6f0df", soft: "#97a5cd" }, tint: [1.00, .93, .86], note: [255, 226, 150] },
    { key: "d", ground: [24, 9, 16],  css: { ground: "#180910", accent: "#ffb163", ink: "#fbeadb", soft: "#c0958f" }, tint: [1.10, .86, .70], note: [255, 214, 160] },
    { key: "k", ground: [2, 19, 30],  css: { ground: "#02131e", accent: "#f0cf55", ink: "#e6f6f1", soft: "#7fb3b8" }, tint: [.78, 1.00, 1.00], note: [214, 250, 236] }
  ];
  let place = 0, from = 0, prog = 1, dir = 1;
  try { const s = +localStorage.getItem("place"); if (s > 0 && s < 3) place = from = s; } catch (e) {}

  // ---- size-dependent buffers
  let W, H, dpr, k, cols, rows, sw, sh, unit, tall, barH;
  let img, px, noise, noise2, fade, playerCell;
  let scenes = [];
  const pics = {};
  let ready = false;

  function loadPics() {
    return Promise.all(Object.keys(ART).map(n => new Promise(res => { const i = new Image(); i.onload = () => { pics[n] = i; res(); }; i.src = ART[n]; })));
  }

  function sampleScene(p) {
    const pic = pics[p.key + (tall ? "_p" : "_l")], pw = pic.width, ph = pic.height / 2;
    const s = Math.max(sw / pw, sh / ph), w = pw * s, h = ph * s, x = (sw - w) / 2, y = tall ? (sh - h) / 2 : (sh - h) * .45;
    const c = document.createElement("canvas"); c.width = sw; c.height = sh;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high"; g.drawImage(pic, 0, 0, pw, ph, x, y, w, h);
    const col = g.getImageData(0, 0, sw, sh).data;
    g.imageSmoothingEnabled = false; g.drawImage(pic, 0, ph, pw, ph, x, y, w, h);
    const md = g.getImageData(0, 0, sw, sh).data, mat = new Uint8Array(sw * sh);
    for (let i = 0; i < mat.length; i++) mat[i] = Math.round(md[i * 4] / 28);
    const base = new Uint8ClampedArray(sw * sh * 3);
    for (let i = 0; i < mat.length; i++) { base[i * 3] = col[i * 4]; base[i * 3 + 1] = col[i * 4 + 1]; base[i * 3 + 2] = col[i * 4 + 2]; }
    return { p, base, cur: base.slice(), mat, curMat: mat.slice(), stars: makeStars(p, mat) };
  }

  function makeStars(p, mat) {
    if (p.key === "k") return [];
    const out = [], n = Math.round(cols * rows / 230);
    for (let i = 0; i < n * 4 && out.length < n; i++) {
      const x = rand(cols * 8) | 0, y = (Math.pow(Math.random(), 1.25) * rows * 8 * .5) | 0;
      if (mat[(y >> 2) * sw + (x >> 2)] !== 0) continue;
      if (p.key === "d" && y > rows * 8 * .2) continue;
      const r = Math.random();
      out.push({ x, y, k: r < .5 ? 0 : r < .9 ? 1 : 2, ph: rand(TAU), sp: rand(.5, 1.8) });
    }
    return out;
  }

  // ---- record player: a small 3D box, seen from above and in front
  const PITCH = .82, DIST = 3.5, SP = Math.sin(PITCH), CP = Math.cos(PITCH);
  const EYE = [0, DIST * SP - .05, -DIST * CP];
  const FWD = [0, -SP, CP], UP = [0, CP, SP];
  const HX = .72, HZ = .53, HY = .25, DISC = [-.16, .0], R = .455, LAB = .36, TOPY = .035;
  const PIV = [.50, .31], ARM = .665;
  let P = null; // player buffers
  const project = (x, y, z) => { const a = y - EYE[1], b = z - EYE[2], d = a * FWD[1] + b * FWD[2]; return [x / d * DIST, (a * UP[1] + b * UP[2]) / d * DIST]; };
  const box = (x, z, hx, hz, r) => { const a = Math.abs(x) - hx + r, b = Math.abs(z) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; };

  function shadePlayer(sx, sy) { // -> [r,g,b,alpha,kind,shadow]
    const dx = sx, dy = FWD[1] * DIST + UP[1] * sy, dz = FWD[2] * DIST + UP[2] * sy;
    let t = -EYE[1] / dy, x = EYE[0] + dx * t, z = EYE[2] + dz * t;
    const linen = 1 + (hash(Math.round(sx * 90), Math.round(sy * 90)) - .5) * .16;
    let d = box(x, z, HX, HZ, .07);
    if (d < 0) {
      if (d > -.012) return [186 * linen, 208 * linen, 232 * linen, 1];
      if (d > -.055) return [104 * linen, 140 * linen, 184 * linen, 1];
      let c = [236, 218, 184], s = 1 - .16 * smooth(-.4, .7, x) - .10 * smooth(.4, -.6, z);
      const q = Math.hypot(x - DISC[0] - .035, z - DISC[1] + .03);       // soft shadow under the record
      s *= .45 + .55 * smooth(R - .03, R + .075, q);
      const base = Math.hypot(x - PIV[0], z - PIV[1]);
      if (base < .085) { c = base < .05 ? [206, 170, 104] : [54, 50, 58]; s = 1.05 - base * 3; }
      else s *= .7 + .3 * smooth(.085, .13, base);
      for (const kz of [-.24, -.385]) {
        const b = Math.hypot(x - .535, z - kz);
        if (b < .052) { c = b < .034 ? [214, 178, 110] : [70, 58, 52]; s = 1.1 - .5 * smooth(-.04, .04, x - .535); }
        else if (b < .08) s *= .82;
      }
      return [c[0] * s, c[1] * s, c[2] * s, 1];
    }
    t = (-HZ - EYE[2]) / dz; x = dx * t; let y = EYE[1] + dy * t;
    if (Math.abs(x) < HX - .012 && y < .01 && y > -HY) {
      let s = .80 - .25 * (-y / HY), c = [92 * linen, 126 * linen, 170 * linen];
      const ym = -HY / 2 - .005;
      if (y > -.02) return [128, 160, 200, 1];
      const g = box(Math.abs(x) - .47, y - ym, .165, .075, .015);
      if (g < 0) { c = g > -.014 ? [196, 158, 96] : [104, 84, 66]; s = .95; }
      const hd = box(x, y - ym + .022, .17, .035, .03);
      if (hd < 0) { c = [38, 34, 40]; s = 1 + smooth(-.0, -.035, y - ym) * .2; if (y - ym + .022 > .012) { c = [92, 84, 92]; } }
      if (Math.abs(Math.abs(x) - .15) < .022 && Math.abs(y - ym - .022) < .034) { c = [222, 184, 112]; s = 1; }
      if (Math.abs(x) < .032 && y > -.085) { c = [232, 196, 122]; s = 1; }
      if (Math.abs(x) > HX - .075 && y < -HY + .065) { c = [188, 150, 92]; s = .85; }
      return [c[0] * s, c[1] * s, c[2] * s, 1];
    }
    if (Math.abs(Math.abs(x) - (HX - .13)) < .05 && y <= -HY && y > -HY - .035) return [30, 26, 32, 1];
    t = (-HY - .035 - EYE[1]) / dy; x = dx * t; z = EYE[2] + dz * t;
    d = Math.max(0, box(x - .03, z, HX - .02, HZ - .02, .1));
    return [0, 0, 0, 0, .66 * Math.exp(-d * 9)];
  }

  function buildPlayer() {
    const usable = rows * 8 * k / dpr - barH;
    const wCss = tall ? Math.min(W * .86, usable * .60) : Math.min(W * .46, usable * .78);
    unit = wCss / 1.5 * dpr / (4 * k);                     // sub-cells per world unit
    const cx = sw / 2, cy = (usable * (tall ? .655 : .60)) * dpr / (4 * k);
    const x0 = Math.max(0, Math.floor(cx - unit * 1.0)), x1 = Math.min(sw, Math.ceil(cx + unit * 1.0));
    const y0 = Math.max(0, Math.floor(cy - unit * .62)), y1 = Math.min(sh, Math.ceil(cy + unit * .86));
    const w = x1 - x0, h = y1 - y0, n = w * h;
    P = { cx, cy, x0, y0, w, h, rgb: new Float32Array(n * 3), a: new Float32Array(n), sh: new Float32Array(n), disc: [], css: { x: W / 2, y: cy * 4 * k / dpr, w: wCss } };
    const A = 3;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let r = 0, g = 0, b = 0, a = 0, s = 0, da = 0, dr = 0, dc = 0, ds = 0;
      for (let v = 0; v < A; v++) for (let u = 0; u < A; u++) {
        const sx = (x0 + i + (u + .5) / A - cx) / unit, sy = -(y0 + j + (v + .5) / A - cy) / unit;
        const c = shadePlayer(sx, sy);
        if (c[3]) { r += c[0]; g += c[1]; b += c[2]; a++; } else s += c[4];
        const ddy = FWD[1] * DIST + UP[1] * sy, t = (TOPY - EYE[1]) / ddy;
        const X = sx * t - DISC[0], Z = EYE[2] + (FWD[2] * DIST + UP[2] * sy) * t - DISC[1], q = Math.hypot(X, Z) / R;
        if (q < 1) { da++; dr += q; dc += X; ds += Z; }
      }
      const o = j * w + i, N = A * A;
      if (a) { P.rgb[o * 3] = r / a; P.rgb[o * 3 + 1] = g / a; P.rgb[o * 3 + 2] = b / a; }
      P.a[o] = a / N; P.sh[o] = s / N;
      if (da) P.disc.push({ o, a: da / N, q: dr / da, th: Math.atan2(ds, dc), X: dc / da, Z: ds / da });
    }
    document.documentElement.style.setProperty("--lift", -(P.css.y - innerHeight * .33 * .53) + "px");
    playerCell = new Uint8Array(cols * rows);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (P.a[j * w + i] > .5) playerCell[((y0 + j) >> 1) * cols + ((x0 + i) >> 1)] = 1;
  }

  // ---- what is on the record right now
  const rec = { env: null, avg: .5, label: [230, 226, 244], next: null, dur: 1, time: 0, playing: false, arm: 0, angle: 0, spin: 0 };
  function envAt(sec) { const e = rec.env; if (!e) return 0; const i = clamp(sec * 10 | 0, 0, e.length - 1); return e[i]; }

  function drawPlayer(S, dt) {
    const T = S.p.tint, cur = S.cur, cm = S.curMat, { x0, y0, w, h } = P;
    for (let j = 0; j < h; j++) for (let i = 0, o = j * w, d = ((y0 + j) * sw + x0) * 3, m = (y0 + j) * sw + x0; i < w; i++, o++, d += 3, m++) {
      const a = P.a[o], s = 1 - P.sh[o]; if (a === 0 && s === 1) continue;
      cur[d] = cur[d] * s * (1 - a) + P.rgb[o * 3] * T[0] * a;
      cur[d + 1] = cur[d + 1] * s * (1 - a) + P.rgb[o * 3 + 1] * T[1] * a;
      cur[d + 2] = cur[d + 2] * s * (1 - a) + P.rgb[o * 3 + 2] * T[2] * a;
      if (a > .5) cm[m] = 8;
    }
    // the record: every groove is the song's own loudness, spiralling inwards
    const TURNS = 11, L = rec.label, e = rec.slow, n = e ? e.length : 0, frac = rec.dur ? rec.time / rec.dur : 0;
    const playedQ = 1 - frac * (1 - LAB - .05) - .02;
    for (const c of P.disc) {
      const x = i => i, o = c.o, ix = x0 + o % w, iy = y0 + (o / w | 0), d = (iy * sw + ix) * 3;
      const th = c.th - rec.angle; let r, g, b, m = 9;
      if (c.q < LAB) {
        const u = (c.X * Math.cos(rec.angle) + c.Z * Math.sin(rec.angle)) / (R * LAB), v = (-c.X * Math.sin(rec.angle) + c.Z * Math.cos(rec.angle)) / (R * LAB);
        const q = c.q / LAB; let s = .98 + .10 * v; m = 8;
        [r, g, b] = L;
        const hu = u * 1.75, hv = (v + .06) * 1.85, hh = hu * hu + hv * hv - .62;          // a heart in the middle
        const dash = q > .74 && q < .86 && ((Math.atan2(v, u) / TAU * 9 + 9) % 1) < .5;      // broken ring, so you can see it turn
        if (hh * hh * hh - hu * hu * hv * hv * hv * 1.5 < 0 || dash) { r *= .26; g *= .20; b *= .28; }
        if (q > .93) s *= .55;
        if (q < .10) { r = g = b = 240; }
        r *= s; g *= s; b *= s;
      } else {
        const turn = (1 - c.q) / (1 - LAB) * TURNS, pos = (turn + ((th / TAU) % 1 + 1) % 1) / (TURNS + 1);
        const lv = n ? e[clamp(pos * n | 0, 0, n - 1)] : .4;
        const f = Math.abs(Math.cos((c.th - .72))); const shine = Math.pow(f, 26) * .85 + Math.pow(Math.abs(Math.cos(c.th - 2.25)), 40) * .35;
        let v = 26 + 66 * lv * lv + 118 * shine * (.55 + .45 * lv);
        r = v * .93; g = v * .92; b = v * 1.12;
        if (c.q > playedQ && c.q < .975 && frac > .002) { const q = .30 + .32 * lv; r = r * (1 - q) + L[0] * q * (.35 + .65 * lv); g = g * (1 - q) + L[1] * q * (.35 + .65 * lv); b = b * (1 - q) + L[2] * q * (.35 + .65 * lv); }
        if (c.q > .975) { r = r * .5 + 70; g = g * .5 + 70; b = b * .5 + 84; }
        if (c.q < LAB + .035) { r *= .5; g *= .5; b *= .5; }
      }
      const a = c.a;
      cur[d] = cur[d] * (1 - a) + r * T[0] * a; cur[d + 1] = cur[d + 1] * (1 - a) + g * T[1] * a; cur[d + 2] = cur[d + 2] * (1 - a) + b * T[2] * a;
      if (a > .5) S.curMat[iy * sw + ix] = m;
    }
    // tone arm: follows the grooves as the song goes on
    const want = rec.arm;                                          // 0 = resting, 1 = on the record
    const rr = (1 - want) * .60 + want * R * (.955 - frac * (.955 - LAB - .07));
    const ddx = DISC[0] - PIV[0], ddz = DISC[1] - PIV[1], dd = Math.hypot(ddx, ddz);
    const A = Math.acos(clamp((dd * dd + ARM * ARM - rr * rr) / (2 * dd * ARM), -1, 1)), a0 = Math.atan2(ddz, ddx) + A;
    const ux = Math.cos(a0), uz = Math.sin(a0), up = .075 + .03 * (1 - want);
    const pt = (s, y) => { const q = project(PIV[0] + ux * s, y, PIV[1] + uz * s); return [P.cx + q[0] * unit, P.cy - q[1] * unit]; };
    const tip = pt(ARM, TOPY + .02), neck = pt(ARM - .11, up), root = pt(0, .075), back = pt(-.12, .075), back0 = pt(-.07, .075);
    const shA = pt(ARM - .02, TOPY), shB = pt(.10, TOPY);
    stroke(S, [shA[0] - .03 * unit, shA[1] + .035 * unit], [shB[0] - .03 * unit, shB[1] + .05 * unit], .014 * unit, [8, 6, 14], .5);
    const foot = pt(0, .01);
    stroke(S, foot, root, .030 * unit, [150 * T[0], 122 * T[1], 78 * T[2]], 1);
    stroke(S, root, neck, .0135 * unit, [238 * T[0], 240 * T[1], 246 * T[2]], 1);
    stroke(S, back0, back, .036 * unit, [66 * T[0], 60 * T[1], 70 * T[2]], 1);
    stroke(S, neck, tip, .026 * unit, [224, 66, 58], 1);
    stroke(S, root, root, .034 * unit, [236 * T[0], 204 * T[1], 138 * T[2]], 1);
  }
  function stroke(S, a, b, r, c, al) {
    r = Math.max(r, .8);
    const X0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r - 1)), X1 = Math.min(sw - 1, Math.ceil(Math.max(a[0], b[0]) + r + 1));
    const Y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r - 1)), Y1 = Math.min(sh - 1, Math.ceil(Math.max(a[1], b[1]) + r + 1));
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-6;
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      const t = clamp(((x + .5 - a[0]) * dx + (y + .5 - a[1]) * dy) / l, 0, 1), d = Math.hypot(x + .5 - a[0] - dx * t, y + .5 - a[1] - dy * t);
      const q = clamp(r - d + .5, 0, 1) * al; if (!q) continue;
      const i = (y * sw + x), o = i * 3, s = 1 - .25 * clamp(((y + .5) - (a[1] + dy * t)) / r, -1, 1);
      S.cur[o] = S.cur[o] * (1 - q) + c[0] * s * q; S.cur[o + 1] = S.cur[o + 1] * (1 - q) + c[1] * s * q; S.cur[o + 2] = S.cur[o + 2] * (1 - q) + c[2] * s * q;
      if (al === 1 && q > .5) S.curMat[i] = 8;
    }
  }

  // ---- movement inside each landscape
  function animate(S, t) {
    const { base, cur, mat, curMat } = S, key = S.p.key;
    if (key !== "k") { cur.set(base); curMat.set(mat); }
    if (key === "m") {
      for (let i = 0; i < mat.length; i++) if (mat[i] === 2) {
        const x = i % sw, y = i / sw | 0, g = Math.sin(y * 1.9 + x * .22 - t * 2.1 + 5 * hash(x >> 2, y)) * .5 + .5, q = .80 + .55 * g * g * g;
        cur[i * 3] = base[i * 3] * q; cur[i * 3 + 1] = base[i * 3 + 1] * q; cur[i * 3 + 2] = base[i * 3 + 2] * q;
      }
    } else if (key === "d") {
      for (let y = sh * .3 | 0; y < sh; y++) for (let x = 0, i = y * sw; x < sw; x++, i++) if (mat[i] === 4) {
        const g = Math.sin(x * .045 + y * .11 - t * .8 + 1.6 * Math.sin(y * .05 + t * .21)), q = 1 + .10 * g;
        cur[i * 3] = base[i * 3] * q; cur[i * 3 + 1] = base[i * 3 + 1] * q; cur[i * 3 + 2] = base[i * 3 + 2] * q;
      }
    } else {
      const amp = sh * .014 * (calm ? .3 : 1);
      for (let y = 0; y < sh; y++) {
        const q = y / sh, w = amp * (1 - smooth(.50, .84, q)) * (1.15 - q);
        for (let x = 0; x < sw; x++) {
          const i = y * sw + x;
          let X = x; if (w > .02) X = clamp(Math.round(x + w * (Math.sin(t * .75 + q * 5.2 + x * .035) + .5 * Math.sin(t * 1.27 + q * 11 + x * .09))), 0, sw - 1);
          const s = y * sw + X, m = mat[s]; curMat[i] = m;
          let l = 1;
          if (m === 5) l = 1 + .14 * (1 - q) * Math.sin((x - sw * .52) / (y + sh * .35) * 17 + t * .5) * Math.sin(t * .33 + x * .02);
          else if (m === 7) l = 1 + .16 * Math.sin(x * .16 + t * .9 + Math.sin(y * .5 + t * .6) * 2);
          cur[i * 3] = base[s * 3] * l; cur[i * 3 + 1] = base[s * 3 + 1] * l; cur[i * 3 + 2] = base[s * 3 + 2] * l;
        }
      }
    }
  }

  // ---- small things that drift: snow, sand, fish, bubbles, notes
  let snow = [], sand = [], fish = [], bubbles = [], notes = [];
  function seed() {
    const w = cols * 8, h = rows * 8, area = w * h;
    snow = Array.from({ length: area / 4200 | 0 }, () => { const d = Math.random(); return { x: rand(w), y: rand(h), d, ph: rand(TAU), k: d < .50 ? 0 : d < .74 ? 1 : d < .93 ? 2 : 3 }; });
    sand = Array.from({ length: area / 11000 | 0 }, () => ({ x: rand(w), y: h * rand(.32, .92), v: rand(50, 150), l: 1 + rand(5) | 0, ph: rand(TAU) }));
    const nf = clamp(area / 2300 | 0, 120, 620);
    fish = Array.from({ length: nf }, () => ({ u: Math.random(), v: (Math.random() + Math.random() + Math.random()) / 1.5 - 1, ph: rand(TAU), s: rand(.9, 1.1) }));
    bubbles = Array.from({ length: 16 }, () => ({ x: 0, y: -1, r: 0, w: rand(9) }));
    notes = [];
  }
  let col32 = (r, g, b) => (255 << 24) | (b << 16) | (g << 8) | r;
  function dot(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < cols * 8 && y < rows * 8) px[y * cols * 8 + x] = c; }
  function plus(x, y, r, c) { for (let i = -r; i <= r; i++) { dot(x + i, y, c); dot(x, y + i, c); } }
  function flake(x, y, c) { for (let i = -3; i <= 3; i++) { dot(x + i, y, c); dot(x + i, y + 1, c); } for (let i = -3; i <= 4; i++) { dot(x, y + i, c); if (Math.abs(i) < 4) { dot(x + i, y + i, c); dot(x - i, y + i, c); } } }
  const cellOf = (x, y) => clamp(y >> 3, 0, rows - 1) * cols + clamp(x >> 3, 0, cols - 1);
  const shown = (x, y) => fade[cellOf(x, y)] < .5;

  const NOTES = [
    ["...###", "...#.#", "...#..", "...#..", ".###..", "####..", ".##..."],
    [".######", ".######", ".#....#", ".#....#", ".#....#", "##...##", "##...##"],
    ["..##", "..#.#", "..#..#", "..#..#", "..#.#.", ".##...", "###...", ".#...."]
  ];
  function emit(strength) {
    if (!P || notes.length > 26) return;
    const a = rand(TAU), q = project(DISC[0] + Math.cos(a) * R * .7, .1, DISC[1] + Math.sin(a) * R * .55);
    notes.push({ x: (P.cx + q[0] * unit) * 4, y: (P.cy - q[1] * unit) * 4, vx: rand(-9, 9), sway: rand(6, 16), ph: rand(TAU), t: 0, life: rand(5, 7.5), k: rand(3) | 0, z: (strength > .62 ? 4 : 3) - (tall ? 1 : 0) });
  }

  function particles(S, t, dt, vis) {
    const w = cols * 8, h = rows * 8, key = S.p.key, m = calm ? .4 : 1, white = col32(255, 255, 255);
    for (const s of S.stars) {
      const b = .5 + .5 * Math.sin(t * s.sp + s.ph); if (!vis(s.x, s.y) || playerCell[cellOf(s.x, s.y)]) continue;
      const v = 110 + 145 * b | 0, c = col32(v, v, Math.min(255, v + 20));
      if (s.k === 0) dot(s.x, s.y, c); else plus(s.x, s.y, b > .72 && s.k === 2 ? 3 : b > .3 ? 1 + (s.k === 2) : 0, c);
    }
    if (key === "m") for (const f of snow) {
      f.y += (12 + 34 * f.d) * dt * m; f.x += (Math.sin(t * .6 + f.ph) * 9 + 5 * f.d) * dt * m;
      if (f.y > h) { f.y = -8; f.x = rand(w); } if (f.x > w) f.x -= w; if (f.x < 0) f.x += w;
      const x = f.x | 0, y = f.y | 0; if (!vis(x, y) || !shown(x, y)) continue;
      if (f.k === 0) { dot(x, y, white); if (f.d > .25) { dot(x + 1, y, white); dot(x, y + 1, white); dot(x + 1, y + 1, white); } }
      else if (f.k === 1) plus(x, y, 1, white); else if (f.k === 2) plus(x, y, 2, white); else flake(x, y, white);
    }
    if (key === "d") for (const g of sand) {
      g.x += g.v * dt * m; g.y -= Math.sin(t * .8 + g.ph) * 4 * dt; if (g.x > w + 10) { g.x = -10; g.y = h * rand(.32, .92); }
      const x = g.x | 0, y = g.y | 0, b = .5 + .5 * Math.sin(t * .7 + g.ph); if (b < .3 || !vis(x, y) || !shown(x, y) || playerCell[cellOf(x, y)]) continue;
      if (S.mat[clamp(y >> 2, 0, sh - 1) * sw + clamp(x >> 2, 0, sw - 1)] !== 4) continue;
      const c = col32(255, 214 + 30 * b | 0, 150 + 60 * b | 0); for (let i = 0; i < g.l * 2; i++) dot(x + i, y, c);
    }
    if (key === "k") {
      for (const f of fish) {
        f.u += .014 * f.s * dt * m; if (f.u > 1) f.u -= 1;
        const u = f.u, X = -.08 + 1.16 * u, bend = q => tall ? .20 + .17 * Math.sin(q * 5.2 + .4 + t * .06) : .27 + .19 * Math.sin(q * 6.1 + .5 + t * .06);
        const th = (.034 + .075 * Math.pow(Math.sin(u * 9 + 1.3) * .5 + .5, 1.2)) * f.v;
        const x = (X + Math.sin(t * .8 + f.ph) * .004) * w | 0, y = (bend(u) + th + Math.sin(t * 1.1 + f.ph) * .004) * h | 0;
        if (!vis(x, y) || playerCell[cellOf(x, y)] || playerCell[cellOf(x - 7, y)]) continue;
        const sl = (bend(u + .01) - bend(u - .01)) / .02 * h / w, gl = Math.pow(Math.sin(u * 46 - t * 1.5 + f.v * 2) * .5 + .5, 3), v = 128 + 127 * gl;
        const c = col32(v * .82 | 0, v * .96 | 0, Math.min(255, v + 18) | 0), c2 = col32(14, 52, 74);
        for (let i = 0; i < 11; i++) { const yy = y - Math.round(sl * i * .8); dot(x - i, yy, c); if (i > 0 && i < 8) { dot(x - i, yy + 1, c); dot(x - i, yy + 2, c2); } if (i > 1 && i < 6) dot(x - i, yy - 1, c2); if (i > 8) { dot(x - i, yy - i + 8, c); dot(x - i, yy + i - 7, c); } }
      }
      for (const b of bubbles) {
        if (b.y < 0) { b.w -= dt; if (b.w > 0) continue; b.w = rand(1, 7); b.x = Math.random() < .5 ? rand(.02, .28) * w : rand(.72, .98) * w; b.y = h * .84; b.r = 1 + rand(3) | 0; }
        b.y -= (22 + 8 * b.r) * dt; b.x += Math.sin(t * 2 + b.w * 9) * 8 * dt;
        const x = b.x | 0, y = b.y | 0; if (!vis(x, y)) continue; const c = col32(206, 246, 246), r = b.r;
        for (let i = -r + 1; i < r; i++) { dot(x + i, y - r, c); dot(x + i, y + r, c); dot(x - r, y + i, c); dot(x + r, y + i, c); }
      }
    }
  }

  function drawNotes(t, dt, S) {
    const N = S.p.note, c = col32(N[0], N[1], N[2]), dark = col32(...S.p.ground);
    for (const n of notes) {
      n.t += dt; const q = n.t / n.life, s = NOTES[n.k], z = n.z; n.y -= (30 + 14 * q) * dt; n.x += n.vx * dt;
      const x = n.x + Math.sin(n.t * 1.5 + n.ph) * n.sway | 0, y = n.y | 0, al = smooth(0, .08, q) * (1 - smooth(.55, 1, q));
      for (let pass = 0; pass < 2; pass++) for (let j = 0; j < s.length; j++) for (let i = 0; i < s[j].length; i++) {
        if (s[j][i] !== "#" || hash(i + n.k * 7 + (n.ph * 99 | 0), j) > al) continue;
        for (let v = 0; v < z; v++) for (let u = 0; u < z; u++) dot(x + i * z + u + (pass ? 0 : 2), y + j * z + v + (pass ? 0 : 2), pass ? c : dark);
      }
    }
    notes = notes.filter(n => n.t < n.life && n.y > -30);
  }

  // ---- turning colours into letters
  function compose(A, B) {
    const stride = cols * 8, moving = prog < 1, front = prog * 1.5 - .25;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const ci = r * cols + c; let S = B, hot = 0;
      if (moving) { const u = dir > 0 ? 1 - c / cols : c / cols, d = front - (u + (noise[ci] - .5) * .42); if (d < 0) S = A; if (Math.abs(d) < .045) hot = 1; }
      const f = fade[ci], g = S.p.ground, s0 = r * 2 * sw + c * 2, s1 = s0 + sw, cur = S.cur;
      let o = r * 8 * stride + c * 8;
      const gc = col32(g[0], g[1], g[2]);
      if (f >= 1 || noise2[ci] < f * 1.5 - .5) { for (let y = 0; y < 8; y++, o += stride) px.fill(gc, o, o + 8); continue; }
      const a = s0 * 3, b = a + 3, d = s1 * 3, e = d + 3;
      const lum = (cur[a] + cur[b] + cur[d] + cur[e]) * .075 + (cur[a + 1] + cur[b + 1] + cur[d + 1] + cur[e + 1]) * .1475 + (cur[a + 2] + cur[b + 2] + cur[d + 2] + cur[e + 2]) * .0275;
      const R0 = RAMPS[S.curMat[s0]] || RAMPS[1];
      const gl = hot ? SCRAMBLE[(noise2[ci] * 97 + frame * .4 | 0) % SCRAMBLE.length] : R0[clamp((lum / 238 * R0.length + (noise[ci] - .5) * 1.7) | 0, 0, R0.length - 1)];
      const nobg = noise[ci] < f * 2.2, up = hot ? 1.5 : 1.22, dn = .56, k2 = 1 - f * .4;
      const F0 = tone(cur, a, up * k2, 10), F1 = tone(cur, b, up * k2, 10), F2 = tone(cur, d, up * k2, 10), F3 = tone(cur, e, up * k2, 10);
      let G0 = gc, G1 = gc, G2 = gc, G3 = gc;
      if (!nobg) { G0 = tone(cur, a, dn, 0); G1 = tone(cur, b, dn, 0); G2 = tone(cur, d, dn, 0); G3 = tone(cur, e, dn, 0); }
      for (let y = 0; y < 8; y++, o += stride) {
        const bits = gl[y], fa = y < 4 ? F0 : F2, fb = y < 4 ? F1 : F3, ga = y < 4 ? G0 : G2, gb = y < 4 ? G1 : G3;
        px[o] = bits & 128 ? fa : ga; px[o + 1] = bits & 64 ? fa : ga; px[o + 2] = bits & 32 ? fa : ga; px[o + 3] = bits & 16 ? fa : ga;
        px[o + 4] = bits & 8 ? fb : gb; px[o + 5] = bits & 4 ? fb : gb; px[o + 6] = bits & 2 ? fb : gb; px[o + 7] = bits & 1 ? fb : gb;
      }
    }
  }
  function tone(a, i, m, add) { let r = a[i] * m + add, g = a[i + 1] * m + add, b = a[i + 2] * m + add * 1.3; const m2 = r > g ? (r > b ? r : b) : (g > b ? g : b); if (m2 > 255) { const q = 255 / m2; r = r * q; g = g * q; b = b * q; } r |= 0; g |= 0; b |= 0; return (255 << 24) | (b << 16) | (g << 8) | r; }

  // ---- frame loop
  let last = 0, clock = 0, frame = 0, lastNote = 0, lastBeat = -1;
  function step(dt) {
    clock += dt; frame++;
    if (prog < 1) prog = Math.min(1, prog + dt / (calm ? .4 : 1.25));
    const go = rec.playing ? 1 : 0;
    rec.spin += (go - rec.spin) * Math.min(1, dt * (go ? 2.2 : 3.2)); if (!go && rec.spin < .01) rec.spin = 0;
    rec.angle = (rec.angle - rec.spin * dt * 2.1) % TAU;
    const armWant = rec.started ? 1 : 0; rec.arm += (armWant - rec.arm) * Math.min(1, dt * 3.5);
    if (rec.playing) {
      const f = rec.time * 10 | 0, gap = clock - lastNote; let hit = false;
      if (rec.on) for (let i = lastBeat < f - 5 ? f : lastBeat + 1; i <= f; i++) if (rec.on.has(i)) hit = true;
      lastBeat = f;
      if ((hit && gap > .36) || gap > 1.5) { emit(envAt(rec.time)); lastNote = clock; }
    }
    const B = scenes[place], A = scenes[from];
    animate(B, clock); drawPlayer(B);
    if (prog < 1) { animate(A, clock); drawPlayer(A); }
    compose(A, B);
    const front = prog * 1.5 - .25;
    const inB = (x, y) => { if (prog >= 1) return true; const c = clamp(x >> 3, 0, cols - 1), i = clamp(y >> 3, 0, rows - 1) * cols + c, u = dir > 0 ? 1 - c / cols : c / cols; return front - (u + (noise[i] - .5) * .42) >= 0; };
    particles(B, clock, dt, inB);
    if (prog < 1) particles(A, clock, dt, (x, y) => !inB(x, y));
    drawNotes(clock, dt, B);
    ctx.putImageData(img, 0, 0);
  }
  function loop(ts) {
    requestAnimationFrame(loop);
    const gap = ts - last; if (gap < 30) return; last = ts;       // about 30 pictures a second
    if (ready) step(Math.min(.1, gap / 1000));
  }

  function layout() {
    W = innerWidth; H = innerHeight; dpr = window.devicePixelRatio || 1; tall = W / H < .85;
    barH = document.getElementById("bar").offsetHeight;
    k = Math.max(1, Math.round(W * dpr / 8 / (tall ? 72 : 190)));
    cols = Math.ceil(W * dpr / (8 * k)); rows = Math.ceil(H * dpr / (8 * k)); sw = cols * 2; sh = rows * 2;
    canvas.width = cols * 8; canvas.height = rows * 8;
    canvas.style.width = cols * 8 * k / dpr + "px"; canvas.style.height = rows * 8 * k / dpr + "px";
    img = ctx.createImageData(cols * 8, rows * 8); px = new Uint32Array(img.data.buffer);
    noise = new Float32Array(cols * rows); noise2 = new Float32Array(cols * rows); fade = new Float32Array(cols * rows);
    const cellCss = 8 * k / dpr;
    for (let i = 0; i < noise.length; i++) {
      const c = i % cols, r = i / cols | 0; noise[i] = hash(c + 11, r + 5); noise2[i] = hash(c * 3 + 1, r * 7 + 2);
      fade[i] = smooth(H - barH - (tall ? 70 : 90), H - barH + 26, (r + .5) * cellCss);   // letters thin out into the bar
    }
    buildPlayer(); seed(); scenes = PLACES.map(sampleScene); prog = 1; from = place;
  }
  function paint() { const c = PLACES[place].css, s = document.documentElement.style; for (const n in c) s.setProperty("--" + n, c[n]); document.querySelector("meta[name=theme-color]").content = c.ground; }

  function turn(d) {
    if (!ready || prog < .55) return;
    from = place; place = (place + d + PLACES.length) % PLACES.length; dir = d; prog = 0; paint();
    try { localStorage.setItem("place", place); } catch (e) {}
  }

  paint();
  loadPics().then(() => { layout(); ready = true; requestAnimationFrame(loop); });
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => ready && layout(), 120); });

  return {
    turn, rec,
    load(file, label, dur) {
      const d = (window.SONGDATA || {})[file]; const B = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      rec.env = d ? Float32Array.from(d.env, c => B.indexOf(c) / 63) : null; rec.on = d ? new Set(d.on) : null; rec.dur = dur || 1; rec.time = 0; lastBeat = -1;
      if (rec.env) { // half-second averages, stretched so quiet and loud parts read clearly
        const e = [], src = rec.env; for (let i = 0; i < src.length; i += 7) { let s = 0, n = 0; for (let j = i; j < Math.min(i + 7, src.length); j++) { s += src[j]; n++; } e.push(s / n); }
        const so = [...e].sort((a, b) => a - b), lo = so[so.length * .08 | 0], hi = so[so.length * .96 | 0]; rec.slow = e.map(v => clamp((v - lo) / (hi - lo + .001), 0, 1));
      } else rec.slow = null;
      const h = label || "#e8e2f4"; rec.label = [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
    },
    level: envAt,
    over(x, y) { if (!P) return false; const r = canvas.getBoundingClientRect(), u = (x - r.left - P.css.x) / P.css.w, v = (y - r.top - P.css.y) / P.css.w; return Math.abs(u) < .5 && v > -.36 && v < .42; },
    _step: step, get place() { return place; }
  };
})();
