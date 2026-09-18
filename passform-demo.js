// <passform-demo> - two-clip video switcher for the passform case study.
//
// Built as a custom element rather than in the page template on purpose: the DC
// runtime rebuilds elements inside sc-if blocks and drops both `class` and parts
// of inline `style`, which makes a stateful widget authored in markup unreliable
// here. Everything below is created at runtime, after the framework has rendered,
// so nothing it does touches this subtree.
(function () {
  if (customElements.get('passform-demo')) return;

  const REDUCED = typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;

  class PassformDemo extends HTMLElement {
    connectedCallback() {
      if (this._init) return;
      this._init = true;

      // x-import hands values over as PROPERTIES, not attributes (support.js
      // camelCases dashed keys and assigns them), so read either source.
      const val = (k) => {
        const a = this.getAttribute(k);
        if (a != null && a !== '') return a;
        return typeof this[k] === 'string' && this[k] ? this[k] : null;
      };

      // Two clips by design - extend to a list if a third ever shows up.
      const clips = [
        { src: val('src1'), cap: val('cap1') },
        { src: val('src2'), cap: val('cap2') },
      ].filter((c) => c.src);
      if (!clips.length) return;

      this.style.display = 'block';
      this.index = 0;

      const style = document.createElement('style');
      style.textContent = `
        .pfd-stage { position: relative; width: 100%; overflow: hidden;
          border: 1px solid #1a1a1e; background: #0e0e12; }
        .pfd-slide { position: absolute; inset: 0; opacity: 0;
          transform: translateX(var(--pfd-off, 0));
          transition: opacity .42s ease, transform .52s cubic-bezier(0.2,0.7,0.2,1);
          pointer-events: none; }
        .pfd-slide[data-on] { opacity: 1; transform: translateX(0); pointer-events: auto; }
        .pfd-slide video { width: 100%; height: 100%; display: block; object-fit: contain; background: #0e0e12; }
        .pfd-nav { position: absolute; top: 50%; transform: translateY(-50%);
          width: 38px; height: 38px; display: flex; align-items: center; justify-content: center;
          background: rgba(10,10,12,0.72); border: 1px solid #2a2a30; color: #e8e6e1;
          font-family: 'Courier Prime', monospace; font-size: 17px; line-height: 1;
          cursor: pointer; padding: 0; transition: background .18s ease, border-color .18s ease, color .18s ease; }
        .pfd-nav:hover { background: #e04a2e; border-color: #e04a2e; color: #fff; }
        .pfd-nav:focus-visible { outline: 2px solid #e04a2e; outline-offset: 2px; }
        .pfd-prev { left: 12px; } .pfd-next { right: 12px; }
        .pfd-bar { display: flex; align-items: baseline; justify-content: space-between;
          gap: 16px; margin-top: 12px; font-family: 'Courier Prime', monospace; }
        .pfd-cap { font-size: 12.5px; font-style: italic; color: #8a8a92; text-align: left; }
        .pfd-count { font-size: 11px; letter-spacing: 0.12em; color: #4a4a52; flex-shrink: 0; }
        @media (prefers-reduced-motion: reduce) {
          .pfd-slide { transition: opacity .2s ease; transform: none !important; }
        }
      `;

      const stage = document.createElement('div');
      stage.className = 'pfd-stage';
      // Reserve height from the first clip's aspect so the page does not jump
      // while the video metadata is still loading.
      stage.style.aspectRatio = val('ratio') || '16 / 9';

      this.slides = clips.map((c, i) => {
        const slide = document.createElement('div');
        slide.className = 'pfd-slide';
        if (i === 0) slide.setAttribute('data-on', '');
        const v = document.createElement('video');
        v.src = c.src;
        v.muted = true;            // these clips carry no audio track at all
        v.loop = true;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
        // Only the visible clip is worth ~5MB on arrival; the other waits.
        v.preload = i === 0 ? 'auto' : 'none';
        v.setAttribute('aria-label', c.cap || 'passform demo clip');
        slide.appendChild(v);
        stage.appendChild(slide);
        return { el: slide, video: v, cap: c.cap || '' };
      });

      const mkNav = (dir, label, glyph) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pfd-nav ' + (dir < 0 ? 'pfd-prev' : 'pfd-next');
        b.setAttribute('aria-label', label);
        b.textContent = glyph;
        b.addEventListener('click', () => this.go(this.index + dir));
        return b;
      };
      if (this.slides.length > 1) {
        stage.appendChild(mkNav(-1, 'Previous clip', '‹'));
        stage.appendChild(mkNav(1, 'Next clip', '›'));
      }

      const bar = document.createElement('div');
      bar.className = 'pfd-bar';
      this.capEl = document.createElement('div');
      this.capEl.className = 'pfd-cap';
      this.capEl.setAttribute('aria-live', 'polite');
      this.countEl = document.createElement('div');
      this.countEl.className = 'pfd-count';
      bar.appendChild(this.capEl);
      bar.appendChild(this.countEl);

      this.appendChild(style);
      this.appendChild(stage);
      this.appendChild(bar);

      // Focusable so the arrow keys have somewhere to land. Deliberately NOT a
      // document-level listener: that would swallow arrow-key page scrolling.
      stage.tabIndex = 0;
      stage.setAttribute('role', 'group');
      stage.setAttribute('aria-label', 'passform demo clips, use arrow keys to switch');
      stage.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        this.go(this.index + (e.key === 'ArrowLeft' ? -1 : 1));
      });

      this.render(true);
    }

    go(next) {
      const n = this.slides.length;
      const i = ((next % n) + n) % n;   // wrap both directions
      if (i === this.index) return;
      this.dir = i > this.index || (this.index === n - 1 && i === 0) ? 1 : -1;
      this.index = i;
      this.render(false);
    }

    render(first) {
      const off = REDUCED ? '0px' : (this.dir === -1 ? '-28px' : '28px');
      this.slides.forEach((s, i) => {
        const on = i === this.index;
        // Incoming slide starts offset on the side it travels from, then the
        // [data-on] rule pulls it to 0 - that is the slide half of the motion.
        if (!on) s.el.style.setProperty('--pfd-off', off);
        else s.el.style.setProperty('--pfd-off', '0px');
        if (on) s.el.setAttribute('data-on', '');
        else s.el.removeAttribute('data-on');
        if (on) {
          if (s.video.preload === 'none') s.video.preload = 'auto';
          const p = s.video.play();
          if (p && p.catch) p.catch(() => {});   // autoplay refusal is not fatal
        } else if (!first) {
          s.video.pause();
        }
      });
      const cur = this.slides[this.index];
      this.capEl.textContent = cur.cap;
      this.countEl.textContent =
        String(this.index + 1).padStart(2, '0') + ' / ' + String(this.slides.length).padStart(2, '0');
    }
  }

  customElements.define('passform-demo', PassformDemo);
})();
