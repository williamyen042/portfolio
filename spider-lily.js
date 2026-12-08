// <spider-lily> - a red spider lily (Lycoris radiata) modelled in 3D and drawn
// as ASCII on a fixed character grid.
//
// The model follows the real plant: a bare stem topped by an umbel of flowers
// on short stalks; each flower has six narrow, wavy tepals that peel back and
// curl, and six long stamens plus a style that reach far past them and arc
// upward. Every loop a white firework rises from the ground and bursts, the
// flowers open out of the burst (buds split, tepals curl back, stamens push out
// and lift), then the stem drips down to the ground like a willow firework. It
// sways and turns in the wind, drops a few letters like leaves, then sheds
// everything and starts over. The cursor pushes letters aside.
//
// Characters follow the strokes: - _ ¯ | / \ ( ) by the direction a line runs,
// where it sits in the cell and how it bends; ' . for faint edges, o anthers.
// Stems are green bands of | on staggered rows (bright core, dim edges), anthers pale yellow.
//
// Attributes:
//   height   CSS height (480px)
//   cell     character height in px (11); characters are 0.6 as wide
//   scene    single | cluster | close (one head, big) | trio (close, plus a smaller lily either side)
//   field    a field of smaller red lilies behind; with the trio, rows receding to a haze
//            of far lilies on a blurred layer of its own (depth of field)
//   flowers  flowers per umbel (5)
//   intro    firework (default) | grow (the stem shoots up with a closed bud)
//   fill     line (default) | shade (tepals in a density ramp instead of strokes) |
//            braille (2x4 dots per cell: 8x the resolution, tepals filled, stems solid)
//   snap     falling leaves move cell by cell
//   view     side (default) | low (looking up at it) | top (looking down into the umbel, slowly turning)
//   bleed    blooms white, then red seeps out from the centre (Tokyo Ghoul's white flowers
//            turning into red spider lilies)
//   glow     soft bloom around the letters
//   petal-lines  1 (default) = tepals as single curled strokes; 3 = centre + both edges
//   label    accessible description
(function () {
  if (customElements.get('spider-lily')) return;

  const FONT = "'Courier Prime', 'Courier New', monospace";
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const hash = (i) => { const h = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return h - Math.floor(h); };
  const rng = (seed) => { let s = seed % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

  // Per-plant loop (seconds after the plant's delay): rocket until `rise`, stem
  // drips `drip` after the burst; sway from `grown`; shed from `shed` over `spread`.
  const T = { rise: 1.4, drip: 2.3, dripLen: 2.2, grown: 6.5, shed: 14.5, spread: 4.5, len: 22 };
  const LEAF = "*'`,~.", BLEAF = '⠁⠂⠄⠈⠐⠠⡀⢀';
  // Braille dot bits by [row][column] inside a cell.
  const DOT = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];
  // Tone by dot count, as braille art does: TONE[n] keeps n dots in an ordered-dither order.
  const TONE = [0x01, 0x04, 0x10, 0x80, 0x08, 0x20, 0x02, 0x40].reduce((m, b, i) => (m.push(m[i] | b), m), [0]);
  const POP = Array.from({ length: 256 }, (_, v) => v.toString(2).replace(/0/g, '').length);
  // A dense cell keeps as many dots as its shade allows (lit = full, shadow = sparse); thin lines are left alone.
  const tone = (d, sh) => (POP[d] > 4 ? d & TONE[clamp(Math.round(1.5 + sh * 0.95), 2, 8)] : d);
  const RAMP = ':-=+*#%';
  const CAMD = 4.5;
  const STEM = [1, 0, 0, 0, 0, 0, 1]; // kinds 0 and 6 are stems (wide band, two columns)
  const BAND = [[1, 1, 1], [-1, 3, 0.5], [2, 3, 0.5]], PAIR = [[1, 2, 1]]; // [column offset, shades darker, alpha]
  const LX = -0.48, LY = 0.72, LZ = -0.5; // light, world space (normalised below)
  const LL = Math.hypot(LX, LY, LZ);

  // 8 shades dark -> light (red flowers, green stems, pale yellow anthers); each
  // blends toward white-hot in 5 heat steps.
  const PALS = [
    [[48, 4, 14], [78, 6, 20], [112, 10, 26], [150, 16, 32], [190, 24, 36], [226, 38, 42], [250, 66, 56], [255, 118, 94]],
    [[16, 30, 10], [28, 50, 16], [44, 76, 22], [64, 104, 30], [88, 136, 40], [116, 168, 52], [148, 196, 70], [190, 224, 110]],
    [[80, 66, 26], [116, 98, 38], [152, 128, 50], [188, 160, 66], [214, 186, 86], [234, 206, 110], [246, 222, 140], [255, 236, 172]],
  ];
  const HOT = [255, 243, 232];
  const COLS = PALS.map((p) => p.map((c) => [0, 1, 2, 3, 4].map((h) => `rgb(${c.map((v, j) => Math.round(v + (HOT[j] - v) * h / 4))})`)));

  function plant(o) {
    const r = rng(o.seed * 7919), fl = [], n = o.flowers;
    for (let i = 0; i < n; i++) {
      const tep = [], sta = [];
      for (let j = 0; j < 6; j++) tep.push({ psi: j * Math.PI / 3 + (r() - 0.5) * 0.4, len: 0.33 + r() * 0.08, curl: 2.7 + r() * 1.0, w: 0.034 + r() * 0.012, ph: r() * TAU });
      for (let k = 0; k < 7; k++) sta.push({ psi: k < 6 ? k * Math.PI / 3 + Math.PI / 6 + (r() - 0.5) * 0.5 : r() * TAU, tilt: k < 6 ? 0.22 + r() * 0.22 : 0.05, len: (k < 6 ? 0.6 : 0.68) + r() * 0.14, bend: 0.6 + r() * 0.45, ph: r() * TAU });
      fl.push({ phi: (i + r() * 0.5) / n * TAU, elev: -0.3 + r() * 0.6, ped: 0.07 + r() * 0.06, delay: r() * 0.7, tep, sta });
    }
    return Object.assign({ fl, lean: (r() < 0.5 ? -1 : 1) * (0.25 + r() * 0.2), leanZ: (r() - 0.5) * 0.3, ph: r() * TAU }, o);
  }

  // Field: [x, z (depth, + is away), height, scale, delay]; not used for the fit.
  const FIELD = [[-1.0, 0.9, 0.18, 0.6, 1.3], [-0.45, 1.8, 0.1, 0.55, 2.4], [0.55, 1.3, 0.1, 0.6, 1.8], [1.05, 0.6, 0.2, 0.58, 1.0],
    [-1.45, 2.2, 0.14, 0.55, 2.0], [1.55, 2.4, 0.12, 0.55, 2.7]]
    .map(([x, z, h, sc, delay], i) => ({ x, z, h, sc, delay, y0: -0.05 - 0.18 * z, seed: 21 + i, flowers: 4, bg: true, sw: 6 })); // stems run down out of sight
  // Trio: the close-up with a smaller lily either side below the head, like the traced
  // version's pair. Placed where they land on screen (X right, Y up, in fit-scale units
  // from the umbel; x undoes the close-up's 0.1 yaw), then mapped back to the world.
  // With `field`, the field fills the gaps between them and the edges, farther back.
  const onScreen = ([X, Y, z, sc, delay], i) => {
    const k = (CAMD + z) / CAMD, h = 1.25 - z * 0.14 + Y * k;
    return { x: X * k - z * 0.1, z, h, sc, delay, seed: 31 + i, flowers: 4, y0: h - 0.9, bg: true, sw: 6 };
  };
  const SIDE = [[-0.86, -0.66, 0.4, 0.6, 0.9], [0.95, -0.74, 0.45, 0.66, 1.5]].map(onScreen);
  // With `field`: rows of smaller lilies on the ground behind them (heads just above
  // y = 0, stems down to -0.5; the nearest row lower and cropped by the frame), drawn
  // on a blurred layer of their own.
  const TRIO_FIELD = [[0.55, -1.9, -0.35, 0.6, 2.0], [0.9, -1.5, 1.55], [1.8, -1.65, -0.55, 0.5, 1.75], [2.9, -2.1, -1.1, -0.1, 0.95, 2.0],
    [4.2, -2.6, -1.6, -0.6, 0.4, 1.4, 2.4, 3.1]]
    .flatMap(([z, ...xs], j) => xs.map((x, i) => [x + 0.25 * (hash(j * 9 + i) - 0.5), z + 0.3 * (hash(j * 7 + i + 3) - 0.5)]))
    .map(([x, z], i) => ({ x, z, h: z < 0.8 ? -0.22 : 0.02 + 0.12 * hash(i + 5), sc: z < 0.8 ? 0.46 : 0.34, delay: 1.3 + 0.22 * z + 0.5 * hash(i + 11), seed: 41 + i, flowers: 3, y0: -0.5, bg: true, sw: 6 }));
  // Beyond the rows: lilies too far away to model, one glyph each, spread evenly over
  // the ground (the view widens with distance).
  function cover() {
    const r = rng(4242), out = [];
    while (out.length < 460) {
      const z = 4.8 + r() * 10, x = (r() - 0.5) * 2 * (2.6 + 0.32 * 15);
      if (Math.abs(x - 0.1) > 2.6 + 0.32 * z) continue;
      out.push({ x, z, y: 0.12 * r(), r: r(), r2: r() });
    }
    return out.sort((a, b) => b.z - a.z); // far first
  }
  const SCENES = {
    single: { plants: [{ x: 0, z: 0, h: 1.05, seed: 7 }] },
    close: { plants: [{ x: 0, z: 0, h: 1.25, seed: 7 }], close: true },
    trio: { plants: [{ x: 0, z: 0, h: 1.25, seed: 7 }, ...SIDE], field: TRIO_FIELD, back: true, close: true, m: 0.62, cy: 0.36, turn: 0.1 }, // head smaller and higher, room below for the pair; a smaller turn keeps them in their gaps
    cluster: { plants: [{ x: 0.05, z: 0, h: 1.3, seed: 7 }, { x: -0.95, z: 0.4, h: 0.9, seed: 3, delay: 0.8, sc: 0.8 }, { x: 0.95, z: 0.3, h: 0.75, seed: 12, delay: 1.5, sc: 0.75 }] },
  };

  // One strand at a time: world points in, projected + splatted out.
  const MAX = 4096;
  const SX = new Float32Array(MAX), SY = new Float32Array(MAX), SZ = new Float32Array(MAX);
  const SA = new Float32Array(MAX), SH = new Float32Array(MAX), SD = new Float32Array(MAX), SO = new Float32Array(MAX);
  const PX = new Float32Array(MAX), PY = new Float32Array(MAX), PZ = new Float32Array(MAX);
  const GX = new Float32Array(MAX), GY = new Float32Array(MAX), GZ = new Float32Array(MAX);
  const GNX = new Float32Array(MAX), GNY = new Float32Array(MAX), GNZ = new Float32Array(MAX), GW = new Float32Array(MAX);

  class SpiderLily extends HTMLElement {
    connectedCallback() {
      if (this._init) return;
      this._init = true;
      const a = (k, d) => this.getAttribute(k) ?? d;
      this.cellBase = parseFloat(a('cell', '11'));
      const scene = SCENES[a('scene', 'single')] || SCENES.single, nf = parseInt(a('flowers', '5'), 10) || 5;
      this.field = this.hasAttribute('field');
      this.plants = [...scene.plants, ...(this.field ? scene.field || FIELD : [])].map((p) => plant({ flowers: nf, delay: 0, sc: 1, y0: 0, ...p }));
      this.closeUp = !!scene.close; this.scene = scene;
      this.cover = this.field && scene.back ? cover() : null; // and the field goes on its own blurred layer
      this.grow = a('intro', 'firework') === 'grow';
      this.shadeFill = a('fill', 'line') === 'shade';
      this.braille = a('fill', 'line') === 'braille';
      this.snap = this.hasAttribute('snap');
      this.tepLines = parseInt(a('petal-lines', this.braille ? '3' : '1'), 10); // braille: ribbons, a dense head like braille art
      this.top = a('view', 'side') === 'top';
      this.low = a('view', 'side') === 'low';
      this.bleed = this.hasAttribute('bleed');
      this.glow = this.hasAttribute('glow');
      const nav = navigator, conn = nav.connection;
      this.lite = this.hasAttribute('lite') || !!(conn && conn.saveData) ||
        (nav.deviceMemory > 0 && nav.deviceMemory <= 4) || (nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4);
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

      Object.assign(this.style, { display: 'block', position: 'relative', height: a('height', '480px') });
      this.canvas = document.createElement('canvas');
      Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', touchAction: 'pan-y' });
      this.canvas.setAttribute('role', 'img');
      this.canvas.setAttribute('aria-label', a('label', 'A red spider lily drawn in ASCII characters, opening from a firework and swaying in the wind.'));
      this.appendChild(this.canvas);
      this.ctx = this.canvas.getContext('2d');
      if (this.cover) { // depth of field: the field behind, soft
        this.bcanvas = this.canvas.cloneNode();
        this.bcanvas.removeAttribute('role'); this.bcanvas.removeAttribute('aria-label');
        this.bcanvas.style.pointerEvents = 'none';
        // fade out toward the edges instead of stopping at them
        this.bcanvas.style.webkitMaskImage = this.bcanvas.style.maskImage = 'radial-gradient(ellipse 52% 62% at 50% 42%, #000 72%, transparent)';
        this.insertBefore(this.bcanvas, this.canvas);
        this.bctx = this.bcanvas.getContext('2d');
      }

      this.ptr = { x: 0, y: 0, in: false };
      const cv = this.canvas, at = (e) => { const r = cv.getBoundingClientRect(); this.ptr.x = e.clientX - r.left; this.ptr.y = e.clientY - r.top; };
      cv.addEventListener('pointermove', (e) => { at(e); this.ptr.in = true; });
      cv.addEventListener('pointerdown', (e) => { at(e); this.ptr.in = true; });
      cv.addEventListener('pointerleave', () => { this.ptr.in = false; });
      cv.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') this.ptr.in = false; });

      this._t0 = performance.now();
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this);
      this.resize();
      this.io = new IntersectionObserver(([e]) => {
        this.visible = e.isIntersecting;
        if (this.visible && !this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
      });
      this.io.observe(this);
    }

    disconnectedCallback() {
      cancelAnimationFrame(this.raf); this.raf = 0;
      if (this.ro) this.ro.disconnect();
      if (this.io) this.io.disconnect();
      this._init = false;
      if (this.canvas) this.canvas.remove();
      if (this.bcanvas) this.bcanvas.remove();
    }

    resize() {
      const r = this.getBoundingClientRect(), W = r.width, H = r.height;
      if (!W || !H) return;
      this.dpr = Math.min(devicePixelRatio || 1, 2);
      this.W = W; this.H = H;
      for (const cv of [this.canvas, this.bcanvas]) if (cv) { cv.width = Math.round(W * this.dpr); cv.height = Math.round(H * this.dpr); }
      const ch = this.cellBase * (this.lite ? 1.35 : 1), cw = ch * 0.6;
      this.ch = ch; this.cw = cw;
      this.cols = Math.ceil(W / cw); this.rows = Math.ceil(H / ch);
      const N = this.cols * this.rows, f = () => new Float32Array(N);
      Object.assign(this, { cW: f(), cFX: f(), cXX: f(), cXY: f(), cYY: f(), cFY: f(), cCV: f(), cZ: f(), cA: f(), cAN: f(), cHT: f(), cOX: f(), cOY: f(), cVX: f(), cVY: f() });
      this.mask = f(); this.cDOT = new Uint8Array(N); this.cDOB = new Uint8Array(N); this.cSH = new Uint8Array(N); this.cKD = new Uint8Array(N); this.touched = new Int32Array(N);
      this.leaves = [];
      // Fit: measure the full bloom at both ends of the slow turn (main plants only;
      // the field may crop; the close-up frames just the head).
      this.nFront = this.scene.plants.length;
      // Phones and lite mode: half the field, so it stays a backdrop (and costs half); lite
      // also keeps one glow layer of three, as filters are slow on weak GPUs.
      this.sparse = this.lite || W < 520;
      this.shown = this.sparse && this.bcanvas ? this.plants.filter((p, i) => i < this.nFront || i % 2) : this.plants;
      if (this.glow) this.canvas.style.filter = 'drop-shadow(0 0 3px rgba(255, 48, 40, 0.75))' + (this.lite ? '' : ' drop-shadow(0 0 10px rgba(255, 30, 30, 0.35))');
      if (this.bcanvas) this.bcanvas.style.filter = 'blur(1.1px)' + (this.glow && !this.lite ? ' drop-shadow(0 0 6px rgba(255, 40, 40, 0.45))' : '');
      const red = this.plants.filter((p) => !p.bg);
      this.xc = red.reduce((s, p) => s + p.x, 0) / red.length;
      this.yc = this.closeUp ? red[0].h : Math.max(...red.map((p) => p.h)) * 0.6;
      this.F = 1; this.ox = this.oy = 0; this.step = 0.05;
      this.box = [Infinity, Infinity, -Infinity, -Infinity];
      this.measure = true;
      for (const el of this.top ? [0, 9.8, 19.6, 29.4] : [5, 13.09, 26, 39.27]) this.paint(11, el);
      this.measure = false;
      const [x0, y0, x1, y1] = this.box;
      // Close-up over a field: head a little higher so the field shows below.
      const lift = this.closeUp && this.field ? 0.07 : 0, m = this.scene.m || 0.9 - 2 * lift, cy = this.scene.cy || 0.5 - lift;
      this.F = Math.min(W / (x1 - x0), H / (y1 - y0)) * m;
      this.ox = W / 2 - this.F * (x0 + x1) / 2; this.oy = H * cy - this.F * (y0 + y1) / 2;
      this.step = (this.braille ? 0.16 : 0.3) * ch / this.F * (this.lite ? 1.4 : 1); // world distance between samples (braille: under a dot apart)
    }

    frame(t) {
      if (!this.visible || !this._init) { this.raf = 0; this._lastT = 0; return; }
      this.raf = requestAnimationFrame((tt) => this.frame(tt));
      // One-time check: frames slower than ~40fps -> lite (bigger cells, fewer samples).
      if (!this.lite && !this._gapChecked && this._lastT) {
        const dt = t - this._lastT;
        if (dt < 250 && !document.hidden) (this._dts = this._dts || []).push(dt);
        if (this._dts && this._dts.length >= 90) {
          this._gapChecked = true;
          if (this._dts.sort((x, y) => x - y)[45] > 25) { this.lite = true; this.resize(); }
          this._dts = null;
        }
      }
      this._lastT = t;
      const el = (t - this._t0) / 1000;
      this.paint(this.reduced ? 10 : el % T.len, this.reduced ? 10 : el);
    }

    // Render the loop at time lt (el = total elapsed, drives the wind).
    paint(lt, el) {
      if (!this.cW || !this.F) return;
      const yaw = this.top ? el * 0.08 : (this.closeUp ? 0.1 : 0.22) + (this.scene.turn || 0.3) * Math.sin(el * 0.12), pitch = this.top ? 0.6 : this.low ? -0.22 : this.closeUp ? 0.14 : 0.18;
      this.cy = Math.cos(yaw); this.sy = Math.sin(yaw); this.cp = Math.cos(pitch); this.sp = Math.sin(pitch);
      // View direction (toward the camera) in world space, for edge-on shading.
      this.vx = this.cp * this.sy; this.vy = this.sp; this.vz = -this.cp * this.cy;
      this.gust = 0.6 + 0.4 * Math.sin(el * 0.31) * Math.sin(el * 0.17 + 1);
      this.el = el; this.lt = lt;
      if (this.measure) return this.shown.forEach((p, i) => !p.bg && this.drawPlant(p, i, lt - p.delay, el));
      this.springs();
      // With a back layer: the trio first (its cells mask the field), then the field.
      const nf = this.bcanvas ? this.nFront : this.shown.length;
      this.layer(0, nf, this.ctx, null);
      if (this.bcanvas) { this.mask.set(this.cW); this.layer(nf, this.shown.length, this.bctx, this.mask); }
    }

    layer(i0, i1, c, mask) {
      this.cW.fill(0); this.nT = 0; this.nL = 0;
      for (let i = i0; i < i1; i++) { const p = this.shown[i]; this.drawPlant(p, i, this.lt - p.delay, this.el); }
      this.draw(c, mask);
    }

    proj(x, y, z) {
      x -= this.xc; y -= this.yc;
      const xr = x * this.cy + z * this.sy, zr = -x * this.sy + z * this.cy;
      const yr = y * this.cp + zr * this.sp, zz = -y * this.sp + zr * this.cp, s = this.F * CAMD / (CAMD + zz);
      return [this.ox + xr * s, this.oy - yr * s, zz];
    }

    drawPlant(p, pi, t, el) {
      if (t < 0) return;
      const sc = p.sc, h = p.h, fw = !this.grow, id = pi << 20;
      const grownW = ease((t - 3.5) / 2.5), g = this.gust;
      // Stem bend (applied as a shear that grows with height; the head follows the tip).
      this.bx = grownW * g * (0.065 * Math.sin(el * 0.9 + p.ph) + 0.018 * Math.sin(el * 2.1 + p.ph * 2));
      this.bz = grownW * g * 0.03 * Math.sin(el * 0.7 + p.ph + 1);
      this.bw = grownW * g * 0.025 * Math.sin(el * 1.7 + p.ph * 1.3); // the stem flexes in the middle, lagging the head
      this.hp = h; this.t = t + p.delay; this.hot = p.bg ? 0.75 : 1; // shed on the loop clock (late plants finish before it wraps); the field never goes fully white
      this.fog = this.bcanvas && pi >= this.nFront ? 0.45 : 1; // on the blurred layer: the blur already sets it back
      this.pstep = this.step * Math.max(0.6, (CAMD + p.z) / CAMD) * (this.fog < 1 && this.braille ? 1.9 : 1); // farther plants: sparser samples; the blurred field doesn't need braille's
      const y0 = p.y0;
      this.groundY = this.proj(p.x, y0, p.z)[1];
      this.pz0 = this.proj(p.x, h, p.z)[2]; // umbel depth, for shading flowers front-to-back
      // Stem: quadratic bezier from the ground to the umbel.
      const gx = p.x, gz = p.z, kx = p.x + p.lean * h * 0.35, kz = p.z + p.leanZ * h * 0.35, ux = p.x + p.lean * h * 0.15, uz = p.z + p.leanZ * h * 0.15;
      const bez = (q, o) => { const m = 1 - q; o[0] = m * m * gx + 2 * m * q * kx + q * q * ux; o[1] = m * m * y0 + m * q * (y0 + h) + q * q * h; o[2] = m * m * gz + 2 * m * q * kz + q * q * uz; return o; };
      const U = [0, 0, 0];
      const gq = fw ? 1 : 1 - (1 - clamp(t / 2.2, 0, 1)) ** 2.5; // grow: how far up the stem has come
      bez(gq, U);
      // Smaller lilies sit lower in the frame, so we'd look down on them (a flat, crab-like
      // dish); turn each toward us by that extra angle so it shows the same profile as the big one.
      const ta = p.bg ? -Math.atan((this.yc - h) / (CAMD + p.z)) : 0;
      this.tc = Math.cos(ta); this.ts = Math.sin(ta); this.U = U;
      const burst = T.rise, ds = burst + T.drip;
      // Stem visibility: firework = drips down from the head; grow = rises with the bud.
      let from = 0, to = gq;
      if (fw) { const q = clamp((t - ds) / T.dripLen, 0, 1); from = 1 - (1 - (1 - q) ** 2); to = q > 0 ? 1 : 0; }
      if (to > 0) {
        const n = Math.max(4, Math.ceil((h - y0) * 1.1 / this.pstep)), o = [0, 0, 0];
        for (let i = 0; i < n; i++) {
          const q = i / (n - 1);
          bez(q, o); SX[i] = o[0]; SY[i] = o[1]; SZ[i] = o[2];
          const vis = q >= from - 1e-6 && q <= to + 1e-6;
          SA[i] = vis ? ease(q / 0.28) : 0; // fades into the dark at the ground
          SD[i] = this.bleed ? 1 - ease((t - (ds + T.dripLen + 1.4 + (1 - q) * 1.2)) / 0.7) : fw ? 1 - ease((t - (ds + T.dripLen * (1 - Math.sqrt(q)))) / 0.6) : 0;
          SH[i] = 6.2; SO[i] = 0.65 + 0.35 * (1 - q);
        }
        this.emit(n, p.sw || 0, id); // stem: 0 = wide band, 6 = two columns
      }
      if (fw && t < burst) return this.rocket(p, t, U);
      if (fw) this.sparks(p, t - burst, U);
      for (let fi = 0; fi < p.fl.length; fi++) {
        const f = p.fl[fi], start = fw ? burst + 0.05 + f.delay * 0.5 : 2.2 + f.delay * 0.6;
        const sF = t - start;
        if (fw && sF < 0) continue;
        this.flower(p, f, id + ((fi + 1) << 14), U, Math.max(0, sF), grownW, el);
      }
    }

    rocket(p, t, U) {
      const gx = p.x, gz = p.z, q = 1 - (1 - t / T.rise) ** 2, n = Math.max(6, Math.ceil(p.h * 0.4 / this.pstep));
      const at = (qq, o) => { o[0] = gx + (U[0] - gx) * qq + 0.015 * Math.sin(qq * 11) * (1 - qq); o[1] = p.y0 + (U[1] - p.y0) * qq; o[2] = gz + (U[2] - gz) * qq; };
      const o = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        const qq = Math.max(0, q - 0.32 * (1 - i / (n - 1))), tp = T.rise * (1 - Math.sqrt(1 - qq));
        at(qq, o); SX[i] = o[0]; SY[i] = o[1]; SZ[i] = o[2];
        SA[i] = Math.exp(-(t - tp) / 0.13); SD[i] = 1; SH[i] = 7; SO[i] = 0;
      }
      this.emit(n, 4, 0);
      // head
      at(q, o); SX[0] = o[0]; SY[0] = o[1]; SZ[0] = o[2]; SA[0] = 1; SD[0] = 1; SH[0] = 7;
      this.emit(1, 5, 0);
      // a few embers dropping off the trail
      for (let k = 0; k < 7; k++) {
        const te = k * 0.18 + 0.1, s = t - te;
        if (s < 0 || s > 0.6) continue;
        at(1 - (1 - te / T.rise) ** 2, o);
        SX[0] = o[0] + (hash(k + p.seed) - 0.5) * 0.08 * s; SY[0] = o[1] - 0.5 * s * s; SZ[0] = o[2];
        SA[0] = 1 - s / 0.6; SD[0] = 1; SH[0] = 7;
        this.emit(1, 4, 0);
      }
    }

    // Burst: a shell of short streaks flying out, drooping and cooling.
    sparks(p, s, U) {
      if (s > 1.5) return;
      const NS = 46, sc = p.sc;
      for (let k = 0; k < NS; k++) {
        const yk = 1 - 2 * (k + 0.5) / NS, rk = Math.sqrt(1 - yk * yk), th = k * 2.39996 + p.seed;
        const dx = rk * Math.cos(th), dz = rk * Math.sin(th), sp = (0.55 + 0.35 * hash(k + p.seed)) * sc;
        for (let j = 0; j < 4; j++) {
          const sj = Math.max(0, s - j * 0.05), d = sp * (1 - Math.exp(-sj / 0.33));
          SX[j] = U[0] + dx * d; SY[j] = U[1] + yk * d - 0.12 * sj * sj; SZ[j] = U[2] + dz * d;
          SA[j] = (1 - s / 1.5) ** 1.4 * (1 - j * 0.22); SD[j] = 1 - 0.85 * ease((s - 0.2) / 1.3); SH[j] = 7; SO[j] = 0;
        }
        this.emit(4, 4, 0);
      }
      if (s < 0.22) { SX[0] = U[0]; SY[0] = U[1]; SZ[0] = U[2]; SA[0] = 1; SD[0] = 1; SH[0] = 7; this.emit(1, 5, 0); }
    }

    flower(p, f, id, U, sF, grownW, el) {
      const sc = p.sc, fw = !this.grow, step = this.pstep;
      const ped = ease(sF / 0.9), open = ease((sF - 0.35) / 3), ext = ease((sF - 0.8) / 2.2), lift = ease((sF - 0.6) / 1.6);
      // Axis: straight up while a bud, out to the flower's own direction as its stalk extends.
      const ce = Math.cos(f.elev);
      let ax = ce * Math.cos(f.phi) * ped, ay = Math.sin(f.elev) * ped + (1 - ped), az = ce * Math.sin(f.phi) * ped;
      const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
      const b1x = -Math.sin(f.phi), b1z = Math.cos(f.phi); // horizontal, across the axis
      const b2x = ay * b1z, b2y = az * b1x - ax * b1z, b2z = -ay * b1x; // A x b1
      const pl = f.ped * sc * (0.25 + 0.75 * ped), cx = U[0] + ax * pl, cy = U[1] + ay * pl, cz = U[2] + az * pl;
      // Stalk
      let n = Math.max(3, Math.ceil(0.14 * sc / step));
      for (let i = 0; i < n; i++) {
        const q = i / (n - 1);
        SX[i] = U[0] + (cx - U[0]) * q; SY[i] = U[1] + (cy - U[1]) * q; SZ[i] = U[2] + (cz - U[2]) * q;
        SA[i] = 1; SD[i] = this.bleed ? 1 - ease((sF - 3.6) / 0.6) : fw ? 1 - ease((sF - 0.1) / 1.2) : 0; SH[i] = 4.2; SO[i] = 0.6;
      }
      this.emit(n, 3, id);
      // Tepals: a strap curling back in the plane of the axis and its own spoke,
      // with crisped (wavy) margins; drawn as a centre line and two edges.
      const trace = fw ? (sF - 0.05) / 0.45 : 9;
      for (let j = 0; j < 6; j++) {
        const tp = f.tep[j], c = Math.cos(tp.psi), s = Math.sin(tp.psi);
        const rx = c * b1x + s * b2x, ry = s * b2y, rz = c * b1z + s * b2z;
        const qx = ay * rz - az * ry, qy = az * rx - ax * rz, qz = ax * ry - ay * rx; // across the strap
        const L = tp.len * sc * (0.55 + 0.45 * open), th0 = 0.22 + 0.09 * open, curl = -0.5 * (1 - open) + tp.curl * open ** 1.3;
        const wv = tp.w * sc * (0.45 + 0.55 * open);
        n = Math.max(5, Math.ceil(tp.len * sc * 1.15 / step));
        const dl = L / (n - 1), flut = 0.012 * grownW * Math.sin(el * (2.6 + tp.ph * 0.3) + tp.ph);
        let px = cx, py = cy, pz = cz;
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1), th = th0 + curl * u ** 1.5, ct = Math.cos(th), st = Math.sin(th);
          const nx = -st * ax + ct * rx, ny = -st * ay + ct * ry, nz = -st * az + ct * rz;
          const fl = flut * u * u;
          GX[i] = px + nx * fl; GY[i] = py + ny * fl; GZ[i] = pz + nz * fl;
          GNX[i] = nx; GNY[i] = ny; GNZ[i] = nz;
          GW[i] = wv * Math.pow(Math.sin(Math.PI * (0.06 + 0.94 * u)), 0.6);
          px += (ct * ax + st * rx) * dl; py += (ct * ay + st * ry) * dl; pz += (ct * az + st * rz) * dl;
        }
        for (let e = 0; e < this.tepLines; e++) {
          const side = [0, 1, -1, 0.5, -0.5][e];
          for (let i = 0; i < n; i++) {
            const u = i / (n - 1), w = GW[i] * side, crisp = 1 + 0.18 * Math.sin(u * 15 + tp.ph + side), lift2 = side ? GW[i] * 0.45 * Math.sin(u * 17 + tp.ph + side * 1.3) : 0;
            SX[i] = GX[i] + qx * w * crisp + GNX[i] * lift2; SY[i] = GY[i] + qy * w * crisp + GNY[i] * lift2; SZ[i] = GZ[i] + qz * w * crisp + GNZ[i] * lift2;
            SA[i] = u <= trace ? 1 : 0;
            SD[i] = this.bleed ? 1 - ease((sF - 3.9 - 1.1 * u) / 0.7) : fw ? 1 - ease((sF - 0.1 - 0.45 * u) / 1.3) : 0;
            const ndl = Math.abs(GNX[i] * LX + GNY[i] * LY + GNZ[i] * LZ) / LL, ndv = GNX[i] * this.vx + GNY[i] * this.vy + GNZ[i] * this.vz;
            SH[i] = 3.4 + 3 * ndl + 0.9 * ndv + (side ? -0.5 : 0);
            SO[i] = 0.2 + 0.35 * (1 - u);
          }
          this.emit(n, 1, id + ((j * 3 + e + 1) << 9));
        }
      }
      // Stamens (6) and style: start along the axis, tilted out between the tepals,
      // then arc upward; they grow out to full length while the tepals curl.
      if (ext < 0.02) return;
      for (let k = 0; k < 7; k++) {
        const st = f.sta[k], c = Math.cos(st.psi), s = Math.sin(st.psi);
        const rx = c * b1x + s * b2x, ry = s * b2y, rz = c * b1z + s * b2z, ct = Math.cos(st.tilt), sn = Math.sin(st.tilt);
        const d0x = ct * ax + sn * rx, d0y = ct * ay + sn * ry, d0z = ct * az + sn * rz;
        const Ls = st.len * sc;
        n = Math.max(6, Math.ceil(Ls / step));
        const dl = Ls * ext / (n - 1), flut = grownW * Math.sin(el * (3.6 + st.ph * 0.4) + st.ph);
        let px = cx + ax * 0.01, py = cy + ay * 0.01, pz = cz + az * 0.01;
        for (let i = 0; i < n; i++) {
          const v = i / (n - 1), u = v * ext, m = lift * st.bend * v ** 1.6; // grows as a scaled copy of its curve
          let dx = d0x * (1 - m), dy = d0y * (1 - m) + m, dz = d0z * (1 - m);
          const dd = Math.hypot(dx, dy, dz); dx /= dd; dy /= dd; dz /= dd;
          const fl = 0.02 * u * u * flut;
          SX[i] = px + b1x * fl; SY[i] = py + fl * 0.4; SZ[i] = pz + b1z * fl;
          SA[i] = 1; SD[i] = this.bleed ? 1 - ease((sF - 4.1 - 1.8 * v) / 0.7) : fw ? 1 - ease((sF - 0.8 - 1.6 * u) / 1.2) : 0; SH[i] = 4.2 + 1.6 * v; SO[i] = 0.45 * (1 - u);
          px += dx * dl; py += dy * dl; pz += dz * dl;
        }
        this.emit(n, 2, id + ((20 + k) << 9), k < 6 && ext > 0.9 && sc > 0.5); // small ones: anthers would clump into dots
      }
    }

    // Wind, projection, shedding, then splat each sample into its cell.
    emit(n, kind, id, anther) {
      const cy = this.cy, sy = this.sy, cp = this.cp, sp = this.sp, F = this.F, ox = this.ox, oy = this.oy;
      const hp = this.hp, bx = this.bx, bz = this.bz, bw = this.bw, xc = this.xc, yc = this.yc, t = this.t;
      if (this.ts) { // turn about the camera's right axis through the umbel
        const [ux, uy, uz] = this.U, c = this.tc, sn = this.ts, k = 1 - c;
        for (let i = 0; i < n; i++) {
          const vx = SX[i] - ux, vy = SY[i] - uy, vz = SZ[i] - uz, d = (cy * vx + sy * vz) * k;
          SX[i] = ux + vx * c - sy * vy * sn + cy * d; SY[i] = uy + vy * c + (sy * vx - cy * vz) * sn; SZ[i] = uz + vz * c + cy * vy * sn + sy * d;
        }
      }
      for (let i = 0; i < n; i++) {
        const hh = Math.max(0, SY[i] / hp), f = hh < 1 ? hh * hh : 2 * hh - 1, fm = hh < 1 ? Math.sin(Math.PI * hh) : 0;
        const x = SX[i] + (bx * f + bw * fm) * hp - xc, z = SZ[i] + bz * hp * f, y = SY[i] - yc;
        const xr = x * cy + z * sy, zr = -x * sy + z * cy;
        const yr = y * cp + zr * sp, zz = -y * sp + zr * cp, s = F * CAMD / (CAMD + zz);
        PX[i] = ox + xr * s; PY[i] = oy - yr * s; PZ[i] = zz;
      }
      if (this.measure) {
        if (this.closeUp ? kind === 1 || kind === 2 : kind < 4) for (let i = 0; i < n; i++) {
          if (SA[i] < 0.02) continue;
          const b = this.box;
          b[0] = Math.min(b[0], PX[i]); b[1] = Math.min(b[1], PY[i]); b[2] = Math.max(b[2], PX[i]); b[3] = Math.max(b[3], PY[i]);
        }
        return;
      }
      const ch = this.ch, palBase = kind === 3 || STEM[kind] ? 8 : 0; // stems and stalks green
      const local = kind >= 1 && kind <= 3 ? 4 : 0, pz0 = this.pz0;
      for (let i = 0; i < n; i++) {
        const dz = clamp(PZ[i], -1, 1), far = Math.max(0, PZ[i] - 1);
        let a = SA[i] * (1 - (0.3 * Math.max(0, dz) + 0.035 * far) * this.fog);
        if (a < 0.02) continue;
        // Depth: the far side of each umbel darker, farther plants darker and fainter still.
        let shade = clamp(SH[i] - (dz * 2.4 + far * 0.15) * this.fog - local * clamp(PZ[i] - pz0, -0.5, 0.5), 0, 7);
        // Shedding: a few letters leave during the sway, then everything goes.
        if ((kind < 4 || kind > 5) && t > T.grown) {
          const sid = id + i, r = hash(sid), amb = hash(sid * 3.17 + 0.5) < 0.012;
          const R = amb ? T.grown + hash(sid * 1.73) * (T.shed - T.grown) : T.shed + T.spread * clamp(SO[i] + 0.2 * (r - 0.5), 0, 1);
          const s = t - R;
          if (s > 0) {
            if (amb || hash(sid * 5.31 + 1) < 0.12) { this.leaf(PX[i], PY[i], s, r, hash(sid * 7.7), palBase + Math.round(shade), a); continue; }
            if (s > 0.35) continue;
            a *= 1 - s / 0.35;
          }
        }
        const i0 = i > 0 ? i - 1 : i, i1 = i < n - 1 ? i + 1 : i;
        let dx = PX[i1] - PX[i0], dy = PY[i1] - PY[i0];
        const dl = Math.hypot(dx, dy);
        if (dl > 1e-4) { dx /= dl; dy /= dl; } else { dx = 0; dy = 1; }
        // Bend of steep strokes: x''(y) > 0 reads as (, < 0 as ).
        let cv = 0;
        if (i0 < i && i < i1 && Math.abs(dy) > 0.7) {
          const ya = PY[i] - PY[i0], yb = PY[i1] - PY[i];
          if (Math.abs(ya) > 0.2 && Math.abs(yb) > 0.2) cv = ((PX[i1] - PX[i]) / yb - (PX[i] - PX[i0]) / ya) / ((PY[i1] - PY[i0]) / 2) * ch;
        }
        const tip = anther && i === n - 1;
        if (this.braille && STEM[kind]) // stems: dot columns side by side (3 for the hero, 2 for the rest), at sub-cell positions
          for (let d = kind === 0 ? -1 : 0; d <= 1; d++) this.splat(PX[i] + d * 0.5 * this.cw, PY[i], PZ[i], dx, dy, cv, palBase + Math.round(shade), SD[i] * this.hot, a, kind, false);
        else this.splat(PX[i], PY[i], PZ[i], dx, dy, cv, tip ? 16 + Math.round(Math.min(7, shade + 1.6)) : palBase + Math.round(shade), SD[i] * this.hot, a, kind, tip);
      }
    }

    splat(px, py, z, dx, dy, cv, shade, heat, a, kind, anther) {
      const c = Math.floor(px / this.cw), r = Math.floor(py / this.ch);
      if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return;
      const k = r * this.cols + c, W = this.cW, DZ = this.braille ? 0.02 : 0.06; // braille: mostly the front strand's dots, so the core keeps its curls
      const bd = this.braille ? DOT[Math.min(3, Math.floor((py / this.ch - r) * 4))][Math.min(1, Math.floor((px / this.cw - c) * 2))] : 0;
      if (W[k] === 0 || z < this.cZ[k] - DZ) { // empty, or this sample hides what was there
        if (W[k] === 0) { this.touched[this.nT++] = k; this.cDOB[k] = 0; } else this.cDOB[k] |= this.cDOT[k]; // braille: what it hides stays, dimmer
        W[k] = 0; this.cXX[k] = this.cXY[k] = this.cYY[k] = this.cFX[k] = this.cFY[k] = this.cCV[k] = this.cAN[k] = this.cHT[k] = this.cA[k] = 0; this.cDOT[k] = 0;
        this.cZ[k] = z; this.cSH[k] = shade; this.cKD[k] = kind;
      } else if (z > this.cZ[k] + DZ) { this.cDOB[k] |= bd; return; } // hidden behind
      else if (z < this.cZ[k]) { this.cZ[k] = z; this.cSH[k] = shade; this.cKD[k] = kind; }
      W[k] += 1;
      this.cDOT[k] |= bd;
      this.cXX[k] += dx * dx; this.cXY[k] += dx * dy; this.cYY[k] += dy * dy;
      this.cFY[k] += py / this.ch - r; this.cFX[k] += px / this.cw - c; this.cCV[k] += cv;
      if (anther) this.cAN[k] = 1;
      if (heat > this.cHT[k]) this.cHT[k] = heat;
      if (a > this.cA[k]) this.cA[k] = a;
      if (kind === 5) this.cKD[k] = 5;
    }

    leaf(px, py, s, r1, r2, shade, a) {
      const F = this.F, k = s - 0.7 * (1 - Math.exp(-s / 0.7));
      let x = px + F * ((0.06 + 0.2 * r1) * k + 0.04 * Math.sin(s * (2.2 + 1.8 * r2) + r1 * TAU) * Math.min(1, s));
      let y = py + F * (0.1 + 0.3 * r2 * r2 + 0.06 * r1) * k;
      const gy = this.groundY + r2 * this.ch * 1.5;
      if (y > gy) y = gy; // lands
      a *= 1 - ease((s - 2.6) / 1.4);
      if (a < 0.03) return;
      const L = this.leaves, j = this.nL++ * 5;
      L[j] = x; L[j + 1] = y; L[j + 2] = Math.floor(s * (2.5 + 2 * r2) + r1 * 5) % LEAF.length; L[j + 3] = shade; L[j + 4] = a;
    }

    pick(k) {
      const w = this.cW[k], fy = this.cFY[k] / w;
      if (this.braille) { const d = tone(this.cDOT[k], this.cSH[k] & 7); return d ? String.fromCharCode(0x2800 + d) : ''; }
      if (this.cKD[k] === 5) return '*';
      if (this.cAN[k] > 0) return 'o';
      if (w < 0.75) return fy < 0.34 ? "'" : fy > 0.66 ? '.' : '·';
      const xx = this.cXX[k] / w, xy = this.cXY[k] / w, yy = this.cYY[k] / w;
      const coh = Math.hypot(xx - yy, 2 * xy) / (xx + yy + 1e-6);
      if (this.shadeFill && this.cKD[k] === 1) return RAMP[Math.min(RAMP.length - 1, Math.floor((this.cSH[k] & 7) / 7.01 * RAMP.length))];
      if (coh < 0.45) return '+';
      let d = -0.5 * Math.atan2(2 * xy, xx - yy); // stroke direction, y up
      if (d < 0) d += Math.PI;
      const deg = d * 57.2958;
      if (deg < 20 || deg > 160) return fy < 0.34 ? '¯' : fy > 0.66 ? '_' : this.cKD[k] === 1 ? '~' : '-';
      if (deg < 38) return fy < 0.34 ? "'" : fy > 0.66 ? '.' : '-';
      if (deg > 142) return fy < 0.34 ? '`' : fy > 0.66 ? ',' : '-';
      if (deg < 74) return '/';
      if (deg > 106) return '\\';
      const fx = this.cFX[k] / w;
      // Grazes the cell edge while the neighbour carries more of the line: leave it to the neighbour.
      if ((fx > 0.75 && this.cW[k + 1] > w) || (fx < 0.25 && this.cW[k - 1] >= w)) return '';
      const c = this.cCV[k] / w;
      return c > 0.05 ? '(' : c < -0.05 ? ')' : '|';
    }

    // Far lilies: smaller and fainter with distance, wind rolling across in waves. They
    // open in a wave after the rows, bleed and shed with the rest.
    drawCover(c, mask) {
      const lt = this.lt, el = this.el, g = this.gust, F = this.F, ch = this.ch, cw = this.cw, cols = this.cols, rows = this.rows;
      let font = 0, fill = '';
      for (let j = 0; j < this.cover.length; j += this.sparse ? 2 : 1) {
        const s = this.cover[j];
        const on = 2.6 + 0.2 * s.z + 0.6 * s.r, off = T.shed + 0.6 + 0.2 * s.z + 2.6 * s.r;
        const a = (1 - (s.z - 4.8) / 11) * ease((lt - on) / 0.35) * (1 - ease((lt - off) / 0.6));
        if (a < 0.03) continue;
        const heat = this.bleed ? 0.75 * (1 - ease((lt - (6.2 + 0.12 * s.z + 0.8 * s.r2)) / 0.8)) : 0;
        const [px, py, zz] = this.proj(s.x, s.y, s.z), k = CAMD / (CAMD + zz);
        const x = px + k * F * g * 0.035 * Math.sin(el * 1.2 - s.x * 0.7 + s.z * 0.45 + s.r * 2);
        const q = Math.floor(x / cw), r = Math.floor(py / ch);
        if (q < 1 || r < 0 || q >= cols - 1 || r >= rows) continue;
        const i = r * cols + q;
        if (mask[i] || mask[i - 1] || mask[i + 1]) continue;
        const size = Math.round(ch * clamp(1.15 * k + 0.25, 0.55, 1) * 2) / 2;
        if (size !== font) { c.font = `400 ${size}px ${FONT}`; font = size; }
        const sh = clamp(Math.round(6.6 - 0.25 * s.z + 1.4 * s.r2), 0, 7), col = COLS[0][sh][Math.round(heat * 4)];
        if (col !== fill) { c.fillStyle = col; fill = col; }
        c.globalAlpha = a;
        c.fillText(lt - on < 0.3 ? '+' : '*', x, py);
      }
      c.font = `400 ${ch}px ${FONT}`;
      return fill;
    }

    // Springs: each cell is pushed by the cursor and pulled home.
    springs() {
      const W = this.W, H = this.H, P = this.ptr, cw = this.cw, ch = this.ch, cols = this.cols;
      const OX = this.cOX, OY = this.cOY, VX = this.cVX, VY = this.cVY;
      const push = P.in && !this.reduced, R = Math.max(26, Math.min(W, H) * 0.07), kp = 0.045 * Math.min(W, H) * 0.48;
      if (push) {
        const c0 = Math.max(0, Math.floor((P.x - R) / cw)), c1 = Math.min(cols - 1, Math.floor((P.x + R) / cw));
        const r0 = Math.max(0, Math.floor((P.y - R) / ch)), r1 = Math.min(this.rows - 1, Math.floor((P.y + R) / ch));
        for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) {
          const k = r * cols + q, dx = (q + 0.5) * cw + OX[k] - P.x, dy = (r + 0.5) * ch + OY[k] - P.y, d = Math.hypot(dx, dy);
          if (d < R && d > 0.01) { const f = (1 - d / R) ** 2 * kp; VX[k] += dx / d * f; VY[k] += dy / d * f; }
        }
      }
      for (let k = 0; k < OX.length; k++) {
        if (OX[k] === 0 && OY[k] === 0 && VX[k] === 0 && VY[k] === 0) continue;
        VX[k] = (VX[k] - OX[k] * 0.055) * 0.86; VY[k] = (VY[k] - OY[k] * 0.055) * 0.86;
        OX[k] += VX[k]; OY[k] += VY[k];
        if (Math.abs(OX[k]) + Math.abs(OY[k]) + Math.abs(VX[k]) + Math.abs(VY[k]) < 0.01) OX[k] = OY[k] = VX[k] = VY[k] = 0;
      }
    }

    // mask: cells taken by the layer in front (the field leaves them and their neighbours dark).
    draw(c, mask) {
      const W = this.W, H = this.H, cw = this.cw, ch = this.ch, cols = this.cols, OX = this.cOX, OY = this.cOY;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.font = `400 ${ch}px ${FONT}`; this._pass = 0;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      let fill = '';
      if (mask && this.cover) {
        // A faint red haze where the field meets the dark, there while it's in flower.
        const lt = this.lt, a = ease((lt - 3) / 2) * (1 - ease((lt - T.shed - 1.5) / 2.5)), y0 = this.proj(0, 0, 15)[1], y1 = this.proj(0, 0, 2.5)[1];
        if (a > 0.01) { // an ellipse, so it fades out before the canvas edges
          const ry = (y1 - y0) * 0.6, gr = c.createRadialGradient(0, 0, 0, 0, 0, ry);
          gr.addColorStop(0, `rgba(150, 12, 28, ${0.11 * a})`); gr.addColorStop(1, 'rgba(150, 12, 28, 0)');
          c.save(); c.translate(W / 2, (y0 + y1) / 2); c.scale(W * 0.48 / ry, 1);
          c.fillStyle = gr; c.fillRect(-ry, -ry, 2 * ry, 2 * ry); c.restore();
        }
        fill = this.drawCover(c, mask);
      }
      // Two passes: strokes, then tepals in bold so the curled core reads as petals.
      for (let pass = 0; pass < 2; pass++) for (let t = 0; t < this.nT; t++) {
        const k = this.touched[t], w = this.cW[k];
        if (w <= 0 || (this.cKD[k] === 1) !== (pass === 1)) continue;
        if (mask && (mask[k] || mask[k - 1] || mask[k + 1])) continue;
        if (t === 0 || this._pass !== pass) { c.font = `${pass && !this.braille ? 700 : 400} ${ch}px ${FONT}`; this._pass = pass; }
        const a = this.cA[k] * Math.min(1, 0.45 + w * 0.4);
        if (a < 0.03) continue;
        const sh = this.cSH[k], ht = Math.round(this.cHT[k] * 4), col = COLS[sh >> 3][sh & 7][ht];
        if (col !== fill) { c.fillStyle = col; fill = col; }
        c.globalAlpha = Math.min(1, a);
        const q = k % cols, r = (k - q) / cols, chr = this.pick(k), kd = this.cKD[k];
        if (!chr) continue;
        const bk = this.braille && !mask && tone(this.cDOB[k] & ~this.cDOT[k], (sh & 7) - 3); // not on the blurred field: lost in the blur
        if (bk) { // braille: the strands behind, two shades darker
          const cb = COLS[sh >> 3][Math.max(0, (sh & 7) - 2)][ht];
          c.fillStyle = cb; c.globalAlpha = Math.min(1, a * 0.75);
          c.fillText(String.fromCharCode(0x2800 + bk), (q + 0.5) * cw + OX[k], (r + 0.5) * ch + OY[k]);
          c.fillStyle = col; c.globalAlpha = Math.min(1, a);
        }
        // Stems sit on staggered rows (odd rows half a cell right) like the traced version.
        const st = STEM[kd], sx = st && r & 1 && !this.braille ? 0.5 * cw : 0, y = (r + 0.5) * ch + OY[k];
        c.fillText(chr, (q + 0.5) * cw + sx + OX[k], y);
        if (!st) continue;
        if (this.braille) continue;
        // Wider stems: a band with a bright core and dim edges, in the empty cells beside it.
        for (const [dq, dsh, da] of kd === 0 ? BAND : PAIR) {
          const k2 = k + dq;
          if (q + dq < 0 || q + dq >= cols || this.cW[k2] !== 0) continue;
          const c2 = COLS[sh >> 3][Math.max(0, (sh & 7) - dsh)][ht];
          if (c2 !== fill) { c.fillStyle = c2; fill = c2; }
          c.globalAlpha = Math.min(1, a * da);
          c.fillText(chr, (q + dq + 0.5) * cw + sx + OX[k2], y);
        }
      }
      const L = this.leaves;
      c.font = `400 ${ch}px ${FONT}`;
      for (let i = 0; i < this.nL; i++) {
        const j = i * 5, sh = L[j + 3], col = COLS[sh >> 3][sh & 7][0];
        let x = L[j], y = L[j + 1];
        if (this.snap) { x = (Math.floor(x / cw) + 0.5) * cw; y = (Math.floor(y / ch) + 0.5) * ch; }
        if (col !== fill) { c.fillStyle = col; fill = col; }
        c.globalAlpha = L[j + 4];
        c.fillText(this.braille ? BLEAF[L[j + 2]] : LEAF[L[j + 2]], x, y);
      }
      c.globalAlpha = 1;
    }
  }

  customElements.define('spider-lily', SpiderLily);
})();
