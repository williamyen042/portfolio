// <glyph-mark> - a shape built out of typed letters.
// Flat at rest; hovering tilts it toward the cursor and inflates it into 3D,
// the cursor shoves letters aside on springs, and dragging spins it (it
// overshoots and springs back on release). Back-facing letters stay as faint
// ghosts, which is what gives the see-through ink look.
//
// Attributes (read on connect; src/text can be swapped live):
//   src      image mask - transparent PNG: opaque = inside; opaque image: anything
//            unlike the top-left (background) colour = inside
//   mask     "contrast" = for photos / manga / halftones: keeps light areas, anything
//            lighter than its surroundings, and anything much darker (dark figures);
//            threshold  how much lighter counts (18, 0-255)
//            drop  "bottom" / "left right" ... removes light regions touching those
//            image edges (e.g. snow or ground), keeping anything dark standing on it
//   text     used as the mask when there is no src (default "*")
//   word     letters to cycle through (default "glyph")
//   color    ink colour, accent  colour for letters the cursor has displaced
//   depth    inflation amount (1), tilt  max hover tilt in radians (0.6)
//   spacing  letter spacing as a fraction of the shape size (0.022), size  letter size (0.028)
//   lite     force low-performance mode (about a third of the letters); it also turns
//            on by itself on weak devices / data saver, or if frames run under ~40fps
//   fill     fraction of interior letters to keep (1); the outline always stays full
//   height  CSS height (420px)
(function () {
  if (customElements.get('glyph-mark')) return;

  const FONT = "'Courier Prime', 'Courier New', monospace";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const L = (() => { const x = -0.45, y = -0.6, z = -0.66, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; })();

  // Rasterise the mask, distance-transform it, and sample a staggered grid.
  // Thickness grows with sqrt(distance from the edge), so strokes come out
  // pillowy rather than extruded.
  // Separable box blur (running sum), edges clamped.
  function boxBlur(src, S, r) {
    const tmp = new Float32Array(S * S), out = new Float32Array(S * S), k = 2 * r + 1;
    for (let y = 0; y < S; y++) {
      const row = y * S;
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, S - 1)];
      for (let x = 0; x < S; x++) {
        tmp[row + x] = acc / k;
        acc += src[row + clamp(x + r + 1, 0, S - 1)] - src[row + clamp(x - r, 0, S - 1)];
      }
    }
    for (let x = 0; x < S; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, S - 1) * S + x];
      for (let y = 0; y < S; y++) {
        out[y * S + x] = acc / k;
        acc += tmp[clamp(y + r + 1, 0, S - 1) * S + x] - tmp[clamp(y - r, 0, S - 1) * S + x];
      }
    }
    return out;
  }

  // mode: null = alpha mask (opaque = inside)
  //       [r,g,b] = colour-keyed mask (anything far from the background colour = inside)
  //       {contrast: T} = local-contrast mask: anything more than T lighter OR darker
  //       than its surroundings is inside. Handles halftones, gradients, and light
  //       shapes on mid-grey (e.g. white wings against a grey sky).
  // paint may return [x, y, w, h], the drawn image rect; pixels outside it are ignored.
  function sampleMask(paint, spacing, mode, fill = 1) {
    const S = 400; // mask resolution - high enough to keep thin pencil lines
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    const keyed = Array.isArray(mode), contrast = mode && mode.contrast;
    if (keyed) { cx.fillStyle = `rgb(${mode})`; cx.fillRect(0, 0, S, S); }
    const rect = paint(cx, S) || [0, 0, S, S];
    const px = cx.getImageData(0, 0, S, S).data;

    let delta = null, guard = null;
    if (contrast) {
      const lum = new Float32Array(S * S);
      for (let i = 0; i < lum.length; i++) {
        const j = i * 4;
        lum[i] = px[j + 3] < 128 ? 255 : 0.3 * px[j] + 0.59 * px[j + 1] + 0.11 * px[j + 2];
      }
      // Small blur kills halftone dots; large blur is the local surrounding tone.
      const near = boxBlur(lum, S, 2), far = boxBlur(boxBlur(lum, S, 25), S, 25); // ~1/8 of the image
      // Inside if: bright outright (light areas never vanish), brighter than the
      // surroundings by T (faint light shapes on grey), or genuinely dark AND much
      // darker than the surroundings (dark figures - but not mid-grey that only
      // looks dark next to something white).
      delta = new Uint8Array(S * S);
      for (let i = 0; i < delta.length; i++) {
        const d = near[i] - far[i];
        // 1 = light, 2 = dark
        delta[i] = near[i] > 200 || d > contrast ? 1 : near[i] < 90 && d < -2.5 * contrast ? 2 : 0;
      }
      // drop: flood-fill away light regions touching these image edges (e.g. the
      // ground in a photo). Dark regions stop the fill, and so does a small zone
      // around them, so the light parts of a figure standing on the ground stay.
      // Figure zone: near dark pixels AND dense with ink lines. Line density
      // (blurred high-pass) is high on drawn figures but low on smooth sky, so dark
      // sky between bright shapes isn't mistaken for a figure.
      const darkMap = new Float32Array(S * S), hp = new Float32Array(S * S);
      const n1 = boxBlur(lum, S, 1), n3 = boxBlur(n1, S, 3);
      for (let i = 0; i < darkMap.length; i++) { darkMap[i] = delta[i] === 2 ? 1 : 0; hp[i] = Math.abs(n1[i] - n3[i]); }
      const nearDark = boxBlur(darkMap, S, 7), lines = boxBlur(hp, S, 6);
      guard = new Uint8Array(S * S);
      for (let i = 0; i < guard.length; i++) guard[i] = nearDark[i] > 0.04 && lines[i] > 14 ? 1 : 0;
      const drop = mode.drop || [];
      if (drop.length) {
        const ex0 = Math.ceil(rect[0]) + 1, ey0 = Math.ceil(rect[1]) + 1, ex1 = Math.floor(rect[0] + rect[2]) - 2, ey1 = Math.floor(rect[1] + rect[3]) - 2;
        const stack = [];
        const seed = (x, y) => { const i = y * S + x; if (delta[i] === 1 && !guard[i]) { delta[i] = 0; stack.push(i); } };
        for (let x = ex0; x <= ex1; x++) { if (drop.includes('top')) seed(x, ey0); if (drop.includes('bottom')) seed(x, ey1); }
        for (let y = ey0; y <= ey1; y++) { if (drop.includes('left')) seed(ex0, y); if (drop.includes('right')) seed(ex1, y); }
        while (stack.length) {
          const i = stack.pop(), x = i % S, y = (i - x) / S;
          if (x > ex0) seed(x - 1, y); if (x < ex1) seed(x + 1, y);
          if (y > ey0) seed(x, y - 1); if (y < ey1) seed(x, y + 1);
        }
      }
    }

    const inside = new Uint8Array(S * S);
    let n = 0, x0 = S, x1 = -1, y0 = S, y1 = -1;
    const rx0 = Math.ceil(rect[0]) + 1, ry0 = Math.ceil(rect[1]) + 1, rx1 = Math.floor(rect[0] + rect[2]) - 2, ry1 = Math.floor(rect[1] + rect[3]) - 2;
    for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
      const i = (y * S + x) * 4;
      const on = contrast ? delta[y * S + x] === 1 || (delta[y * S + x] === 2 && guard[y * S + x]) // dark only counts on a figure
        : keyed ? Math.hypot(px[i] - mode[0], px[i + 1] - mode[1], px[i + 2] - mode[2]) > 90
        : px[i + 3] > 128;
      if (!on) continue;
      inside[y * S + x] = 1; n++;
    }
    // Contrast masks pick up texture specks; drop islands under 1.5% of the shape.
    if (contrast) {
      const seen = new Uint8Array(S * S), min = Math.max(25, n * 0.015);
      for (let s = 0; s < inside.length; s++) {
        if (!inside[s] || seen[s]) continue;
        const comp = [s], stack = [s];
        seen[s] = 1;
        while (stack.length) {
          const i = stack.pop(), x = i % S;
          for (const j of [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, i - S, i + S]) {
            if (j >= 0 && j < inside.length && inside[j] && !seen[j]) { seen[j] = 1; stack.push(j); comp.push(j); }
          }
        }
        if (comp.length < min) for (const i of comp) inside[i] = 0;
      }
      // Around dark figures, close small gaps in their outline (blur + threshold),
      // so the hole fill below can solidify them. Wings etc. are left untouched.
      const inF = new Float32Array(S * S);
      for (let i = 0; i < inF.length; i++) inF[i] = inside[i];
      const soft = boxBlur(inF, S, 3);
      for (let i = 0; i < inside.length; i++) if (guard[i] && soft[i] > 0.3) inside[i] = 1;
      // Fill enclosed holes: mid-grey parts of a figure (neither light nor dark)
      // are outlined but not caught, so anything the outside can't reach is inside.
      const outside = new Uint8Array(S * S), stack = [];
      const go = (i) => { if (!inside[i] && !outside[i]) { outside[i] = 1; stack.push(i); } };
      for (let k = 0; k < S; k++) { go(k); go((S - 1) * S + k); go(k * S); go(k * S + S - 1); }
      while (stack.length) {
        const i = stack.pop(), x = i % S;
        if (x > 0) go(i - 1); if (x < S - 1) go(i + 1);
        if (i >= S) go(i - S); if (i < S * (S - 1)) go(i + S);
      }
      // Only holes that sit mostly in the figure zone - gaps between feathers stay open.
      for (let s0 = 0; s0 < inside.length; s0++) {
        if (inside[s0] || outside[s0]) continue;
        const comp = [s0];
        outside[s0] = 1;
        let inGuard = 0;
        for (let k = 0; k < comp.length; k++) {
          const i = comp[k], x = i % S;
          inGuard += guard[i];
          for (const j of [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, i - S, i + S]) {
            if (j >= 0 && j < inside.length && !inside[j] && !outside[j]) { outside[j] = 1; comp.push(j); }
          }
        }
        if (inGuard > comp.length * 0.5) for (const i of comp) inside[i] = 1;
      }
    }
    n = 0;
    for (let i = 0; i < inside.length; i++) {
      if (!inside[i]) continue;
      n++;
      const x = i % S, y = (i - x) / S;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (n < 30) return null;

    // Two-pass chamfer distance to the nearest outside pixel.
    const D = new Float32Array(S * S);
    for (let i = 0; i < D.length; i++) D[i] = inside[i] ? 1e9 : 0;
    const get = (x, y) => (x < 0 || y < 0 || x >= S || y >= S ? 0 : D[y * S + x]);
    const R2 = Math.SQRT2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (inside[i]) D[i] = Math.min(D[i], get(x - 1, y) + 1, get(x, y - 1) + 1, get(x - 1, y - 1) + R2, get(x + 1, y - 1) + R2);
    }
    for (let y = S - 1; y >= 0; y--) for (let x = S - 1; x >= 0; x--) {
      const i = y * S + x;
      if (inside[i]) D[i] = Math.min(D[i], get(x + 1, y) + 1, get(x, y + 1) + 1, get(x + 1, y + 1) + R2, get(x - 1, y + 1) + R2);
    }
    let dmax = 1;
    for (let i = 0; i < D.length; i++) if (D[i] > dmax) dmax = D[i];

    const half = Math.max(x1 - x0, y1 - y0) / 2 || 1, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const thick = (x, y) => { const d = get(clamp(x, 0, S - 1), clamp(y, 0, S - 1)); return d ? 0.03 + 0.12 * Math.sqrt(d / dmax) : 0; };
    const step = Math.max(2, spacing * half); // fixed to letter size, so every shape reads cleanly
    const pts = [];
    let row = 0;
    for (let y = y0; y <= y1; y += step, row++) {
      const yi = Math.round(y);
      for (let x = x0 + (row & 1 ? step / 2 : 0); x <= x1; x += step) {
        const xi = Math.round(x);
        if (!inside[yi * S + xi]) continue;
        // fill < 1 thins the interior; the outline band and figures keep every letter.
        if (fill < 1 && !(guard && guard[yi * S + xi]) && D[yi * S + xi] > step * 1.5 && (((xi * 73856093) ^ (yi * 19349663)) >>> 0) % 1000 >= fill * 1000) continue;
        // Slopes in mask units (pixels -> [-1,1] space multiplies by `half`).
        const tx = (thick(xi + 2, yi) - thick(xi - 2, yi)) / 4 * half;
        const ty = (thick(xi, yi + 2) - thick(xi, yi - 2)) / 4 * half;
        // Outward edge direction = toward decreasing distance.
        const ex = get(xi - 2, yi) - get(xi + 2, yi), ey = get(xi, yi - 2) - get(xi, yi + 2);
        const el = Math.hypot(ex, ey) || 1;
        pts.push({ x: (xi - mx) / half, y: (yi - my) / half, t: thick(xi, yi), tx, ty, edge: D[yi * S + xi] <= step, ex: ex / el, ey: ey / el });
      }
    }
    return { pts, gap: step / half, inside, S };
  }

  class GlyphMark extends HTMLElement {
    static get observedAttributes() { return ['src', 'text', 'mask', 'threshold', 'drop']; }

    connectedCallback() {
      if (this._init) return;
      this._init = true;
      const a = (k, d) => this.getAttribute(k) ?? d;
      this.word = (a('word', 'glyph').replace(/\s+/g, '')) || 'glyph';
      this.color = a('color', '#e8e6e1');
      this.accent = a('accent', '');
      this.depthMax = parseFloat(a('depth', '1'));
      this.tiltMax = parseFloat(a('tilt', '0.6'));
      this.baseSpacing = parseFloat(a('spacing', '0.022'));
      this.baseSize = parseFloat(a('size', '0.028'));
      // Lite mode (~1/3 of the letters) on weak devices or data saver; frame() also
      // switches to it once if the animation measures slower than ~40fps.
      const nav = navigator, conn = nav.connection;
      this.lite = this.hasAttribute('lite') || !!(conn && conn.saveData) ||
        (nav.deviceMemory > 0 && nav.deviceMemory <= 4) || (nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4);
      this.applyLite();
      this.fill = parseFloat(a('fill', '1'));
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

      Object.assign(this.style, { display: 'block', position: 'relative', height: a('height', '420px') });
      this.canvas = document.createElement('canvas');
      Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', cursor: 'grab', touchAction: 'pan-y', outline: 'none' });
      this.canvas.tabIndex = 0;
      this.canvas.setAttribute('role', 'img');
      this.canvas.setAttribute('aria-label', a('label', 'Interactive mark made of letters. Hover to tilt it into 3D, drag or use arrow keys to rotate.'));
      this.appendChild(this.canvas);
      this.ctx = this.canvas.getContext('2d');

      // tilt: eased toward the cursor. spin: drag rotation on a damped spring.
      this.v = { yaw: 0, pitch: 0, sYaw: 0, sPitch: 0, vYaw: 0, vPitch: 0, depth: 0 };
      this.ptr = { x: 0, y: 0, in: false, mouse: true };
      this.drag = null;
      this.keyed = 0;
      this.m = new Float32Array(9);
      this.glyphs = [];

      this.loadShape();
      this.bind();
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this);
      this.resize();
      // Only animate while on screen.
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
    }

    attributeChangedCallback() { if (this._init) this.loadShape(); }

    applyLite() {
      // Wider spacing cuts the count; slightly bigger letters keep the shape readable.
      this.spacing = this.baseSpacing * (this.lite ? 1.7 : 1);
      this.size = this.baseSize * (this.lite ? 1.3 : 1);
    }

    loadShape() {
      const src = this.getAttribute('src');
      if (src) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            // Opaque image? Then its top-left pixel is the background to key out.
            const t = document.createElement('canvas');
            t.width = t.height = 32;
            const tc = t.getContext('2d', { willReadFrequently: true });
            tc.drawImage(img, 0, 0, 32, 32);
            const d = tc.getImageData(0, 0, 32, 32).data;
            let opaque = true;
            for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { opaque = false; break; }
            const contrast = this.getAttribute('mask') === 'contrast';
            const mode = contrast ? { contrast: parseFloat(this.getAttribute('threshold') || '18'), drop: (this.getAttribute('drop') || '').split(/[\s,]+/) }
              : opaque ? [d[0], d[1], d[2]] : null;
            this.build(sampleMask((c, S) => {
              const k = Math.min(S / img.naturalWidth, S / img.naturalHeight) * 0.94;
              const w = img.naturalWidth * k, h = img.naturalHeight * k;
              // Contrast mode: stretch a copy underneath so the margins hold
              // similar tones and the image border doesn't read as an edge.
              if (contrast) c.drawImage(img, 0, 0, S, S);
              c.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
              return [(S - w) / 2, (S - h) / 2, w, h];
            }, this.spacing, mode, this.fill));
          } catch (e) { this.buildText(); } // cross-origin image without CORS
        };
        img.onerror = () => this.buildText();
        img.src = src;
      } else this.buildText();
    }

    buildText() {
      const text = this.getAttribute('text') || '*';
      const draw = () => this.build(sampleMask((c, S) => {
        c.font = `700 ${S}px ${FONT}`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        const w = c.measureText(text).width;
        if (w > S * 0.94) c.font = `700 ${S * S * 0.94 / w}px ${FONT}`;
        c.fillStyle = '#000';
        c.fillText(text, S / 2, S / 2);
      }, this.spacing, null, this.fill));
      document.fonts && document.fonts.load ? document.fonts.load(`700 40px ${FONT}`).then(draw, draw) : draw();
    }

    build(shape) {
      if (!shape) return;
      this.mask = shape; // inspectable for debugging
      const word = this.word, out = [];
      const n = [0, 0, 0]; // per-face counters so the front reads the word in order
      const add = (x, y, z, nx, ny, nz, kind) => {
        const l = Math.hypot(nx, ny, nz) || 1;
        out.push({ hx: x, hy: y, hz: z, nx: nx / l, ny: ny / l, nz: nz / l, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, ch: word[n[kind]++ % word.length], kind });
      };
      for (const p of shape.pts) {
        add(p.x, p.y, -p.t, -p.tx, -p.ty, -1, 0); // front (camera side is -z)
        add(p.x, p.y, p.t, -p.tx, -p.ty, 1, 2);   // back
        if (p.edge) {
          // Fill the side wall so it reads solid when turned edge-on.
          const layers = Math.max(1, Math.round((2 * p.t) / shape.gap) - 1);
          for (let k = 1; k <= layers; k++) {
            const z = -p.t + (2 * p.t * k) / (layers + 1), u = z / p.t;
            add(p.x, p.y, z, p.ex * (1 - u * u * 0.5), p.ey * (1 - u * u * 0.5), u * 0.6, 1);
          }
        }
      }
      this.glyphs = out;
      this.order = out.map((_, i) => i);
      this.proj = new Float32Array(out.length * 4);
    }

    resize() {
      const r = this.getBoundingClientRect();
      this.dpr = Math.min(devicePixelRatio || 1, 2);
      this.W = r.width; this.H = r.height;
      this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
      this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
      this.F = Math.min(r.width, r.height) * 0.4;
    }

    bind() {
      const cv = this.canvas;
      const at = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      cv.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        cv.setPointerCapture(e.pointerId);
        const p = at(e);
        Object.assign(this.ptr, p, { in: true, mouse: e.pointerType === 'mouse' });
        this.drag = { x: p.x, y: p.y, moved: 0 };
      });
      cv.addEventListener('pointermove', (e) => {
        const p = at(e);
        Object.assign(this.ptr, p, { mouse: e.pointerType === 'mouse' });
        if (e.pointerType === 'mouse') this.ptr.in = true;
        const d = this.drag;
        if (!d) return;
        const dx = p.x - d.x, dy = p.y - d.y;
        d.x = p.x; d.y = p.y; d.moved += Math.abs(dx) + Math.abs(dy);
        if (d.moved > 5) {
          cv.style.cursor = 'grabbing';
          // Velocity carries into the release, so a flick overshoots before springing home.
          this.v.vYaw = dx * 0.01; this.v.vPitch = dy * 0.01;
          this.v.sYaw += this.v.vYaw;
          this.v.sPitch = clamp(this.v.sPitch + this.v.vPitch, -1.4, 1.4);
        }
      });
      const end = (e) => {
        this.drag = null;
        cv.style.cursor = 'grab';
        if (e.pointerType !== 'mouse') this.ptr.in = false;
      };
      cv.addEventListener('pointerup', end);
      cv.addEventListener('pointercancel', end);
      cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !this.drag) this.ptr.in = false; });
      cv.addEventListener('keydown', (e) => {
        const k = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] }[e.key];
        if (e.key === 'Escape') { this.v.sYaw = this.v.sPitch = this.v.vYaw = this.v.vPitch = 0; this.keyed = 0; }
        else if (k) { this.v.sYaw += k[0]; this.v.sPitch += k[1]; this.keyed = performance.now(); }
        else return;
        e.preventDefault();
      });
    }

    frame(t) {
      if (!this.visible || !this._init) { this.raf = 0; this._lastT = 0; return; }
      this.raf = requestAnimationFrame((tt) => this.frame(tt));

      // One-time performance checks -> lite mode:
      //  - frame gaps: median of the first 90 over 25ms (<40fps)
      //  - draw work: median of the first 30 frames in 3D (the costly state) over 12ms
      const t0 = performance.now();
      const median = (arr) => arr.sort((x, y) => x - y)[arr.length >> 1];
      const goLite = () => { this.lite = true; this.applyLite(); this.loadShape(); };
      if (!this.lite && !this._gapChecked && this._lastT && this.glyphs.length) {
        const dt = t - this._lastT;
        if (dt < 250 && !document.hidden) (this._dts = this._dts || []).push(dt);
        if (this._dts && this._dts.length >= 90) {
          this._gapChecked = true;
          if (median(this._dts) > 25) goLite();
          this._dts = null;
        }
      }
      this._lastT = t;
      const v = this.v, P = this.ptr, W = this.W, H = this.H, red = this.reduced;
      const dragging = !!(this.drag && this.drag.moved > 5);
      const keyed = this.keyed && t - this.keyed < 1800;
      const hover = P.in && !red;

      // Hover tilt: ease 8%/frame toward where the cursor is.
      const gp = hover && !dragging ? clamp((P.y - H / 2) / (H / 2), -1, 1) * this.tiltMax : 0;
      const gy = hover && !dragging ? clamp((P.x - W / 2) / (W / 2), -1, 1) * -this.tiltMax : 0;
      v.pitch += (gp - v.pitch) * 0.08;
      v.yaw += (gy - v.yaw) * 0.08;

      // Drag spin: damped spring back to zero once released.
      if (!dragging && !keyed) {
        v.vYaw = (v.vYaw - v.sYaw * 0.045) * 0.86;
        v.vPitch = (v.vPitch - v.sPitch * 0.045) * 0.86;
        v.sYaw += v.vYaw; v.sPitch += v.vPitch;
        if (red) { v.sYaw *= 0.5; v.sPitch *= 0.5; }
      }

      // Inflate while interacting, deflate to the flat mark otherwise.
      const gd = dragging || keyed || hover || Math.abs(v.sYaw) + Math.abs(v.sPitch) > 0.02 ? this.depthMax : 0;
      v.depth += (gd - v.depth) * (gd > v.depth ? 0.09 : 0.06);
      if (v.depth < 0.001) v.depth = 0;

      const yaw = v.yaw + v.sYaw, pitch = v.pitch + v.sPitch;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), m = this.m;
      m[0] = cy;       m[1] = 0;  m[2] = sy;
      m[3] = sp * sy;  m[4] = cp; m[5] = -sp * cy;
      m[6] = -cp * sy; m[7] = sp; m[8] = cp * cy;

      const CAM = 3.4, f = this.F, ox = W / 2, oy = H / 2;
      const R = Math.max(26, Math.min(W, H) * 0.065); // cursor push radius
      const push = hover && (P.mouse || !dragging);
      const G = this.glyphs, proj = this.proj, depth = v.depth;

      for (let i = 0; i < G.length; i++) {
        const g = G[i];
        // Each letter sits on a spring toward home.
        g.vx = (g.vx - g.ox * 0.055) * 0.86;
        g.vy = (g.vy - g.oy * 0.055) * 0.86;
        g.vz = (g.vz - g.oz * 0.055) * 0.86;
        const x = g.hx + g.ox, y = g.hy + g.oy, z = g.hz * depth + g.oz;
        const rx = m[0] * x + m[1] * y + m[2] * z;
        const ry = m[3] * x + m[4] * y + m[5] * z;
        const rz = m[6] * x + m[7] * y + m[8] * z;
        const s = (f * CAM) / (CAM + rz), sx = ox + rx * s, sy2 = oy + ry * s;
        if (push) {
          const dx = sx - P.x, dy = sy2 - P.y, d = Math.hypot(dx, dy);
          if (d < R && d > 0.01) {
            // Screen-space shove, rotated back into model space (transpose of m).
            const k = (1 - d / R) ** 2 * 0.045, ux = (dx / d) * k, uy = (dy / d) * k;
            g.vx += m[0] * ux + m[3] * uy; g.vy += m[1] * ux + m[4] * uy; g.vz += m[2] * ux + m[5] * uy;
          }
        }
        g.ox += g.vx; g.oy += g.vy; g.oz += g.vz;
        const o = i * 4;
        proj[o] = sx; proj[o + 1] = sy2; proj[o + 2] = rz; proj[o + 3] = s;
      }

      // Painter's algorithm: far letters first.
      const order = this.order;
      if (depth > 0.01) order.sort((a, b) => proj[b * 4 + 2] - proj[a * 4 + 2]);

      const c = this.ctx;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const mix = Math.min(1, depth / Math.max(0.01, this.depthMax));
      let font = '', fill = '';
      for (const i of order) {
        const g = G[i], o = i * 4;
        const flat = g.kind === 0 ? 1 : 0; // flat: only the front face is inked
        let alpha = flat;
        if (mix > 0) {
          const nx = m[0] * g.nx + m[1] * g.ny + m[2] * g.nz;
          const ny = m[3] * g.nx + m[4] * g.ny + m[5] * g.nz;
          const nz = m[6] * g.nx + m[7] * g.ny + m[8] * g.nz;
          const lam = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
          // Facing letters are lit ink; back-facing ones stay as faint ghosts.
          const lit = nz < 0.1 ? 0.28 + 0.72 * lam : 0.06 + 0.1 * lam;
          alpha = flat + (lit - flat) * mix;
        }
        if (alpha < 0.03) continue;
        const size = Math.round(this.size * proj[o + 3] * 2) / 2;
        if (size < 2) continue;
        const fnt = `400 ${size}px ${FONT}`;
        if (fnt !== font) { c.font = fnt; font = fnt; }
        const col = this.accent && Math.abs(g.ox) + Math.abs(g.oy) + Math.abs(g.oz) > 0.025 ? this.accent : this.color;
        if (col !== fill) { c.fillStyle = col; fill = col; }
        c.globalAlpha = alpha;
        c.fillText(g.ch, proj[o], proj[o + 1]);
      }
      c.globalAlpha = 1;

      if (!this.lite && !this._workChecked && depth > 0.5) {
        (this._work = this._work || []).push(performance.now() - t0);
        if (this._work.length >= 30) {
          this._workChecked = true;
          if (median(this._work) > 12) goLite();
          this._work = null;
        }
      }
    }
  }

  customElements.define('glyph-mark', GlyphMark);
})();
