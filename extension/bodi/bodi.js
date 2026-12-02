/* Bodi sprites. One ES module, no dependencies. Used by the site and the extension.

   import { bodiAsset } from './bodi.js';
   bodiAsset('nudge', { size: 96 })        // -> URL of the right file for that product moment

   <script type="module" src="bodi/bodi.js"></script>
   <bodi-sprite moment="nudge" size="96"></bodi-sprite>

   `moment` is a key from manifest.json "moments" (nudge, setup, lock, block-done, ...), one of its
   aliases (watch, proud, ...), or a raw asset id (mood-nudge). The manifest is the single source of
   truth; this file never hard-codes a file name.

   No top-level await (extension service workers forbid it). bodiAsset() returns '' until the manifest has
   loaded, so scripts do `await ready` first; <bodi-sprite> does that itself.

   Content scripts run in an isolated world with no customElements, so there use bodiHTML() / bodiAsset()
   and bring BODI_CSS into the shadow root. */

const BASE = new URL('.', import.meta.url);

let manifest = null;
export const ready = (async () => {
  try {
    const r = await fetch(new URL('manifest.json', BASE));
    manifest = await r.json();
  } catch (e) {
    manifest = null;
  }
  return manifest;
})();

export const getManifest = () => manifest;

const REDUCED = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const DPR = () => Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);

/** { key, primary, fallback } for a moment, alias or asset id; null if unknown. */
export function resolveMoment(moment) {
  if (!manifest || !moment) return null;
  const key = (manifest.aliases && manifest.aliases[moment]) || moment;
  const m = manifest.moments[key];
  if (m) return { key, primary: m.primary, fallback: m.fallback || null };
  if (manifest.assets[moment]) return { key: moment, primary: moment, fallback: null };
  return null;
}

function pick(assetId, size, format) {
  const a = manifest && manifest.assets[assetId];
  if (!a) return '';
  const f = a.files;
  if (format === 'svg' && f.svg) return new URL(f.svg, BASE).href;
  const want = format === 'png' ? 'png' : 'webp';
  const sz = size * DPR() <= 256 ? '256' : '512';
  const file = f[want + sz] || f['webp' + sz] || f[want + '256'] || f.webp256;
  return file ? new URL(file, BASE).href : '';
}

/** URL of the asset for a moment. size is CSS px; format is 'auto' (webp), 'png' or 'svg' when traced. */
export function bodiAsset(moment, { size = 96, format = 'auto' } = {}) {
  const r = resolveMoment(moment);
  return r ? pick(r.primary, size, format) : '';
}

/** { id, url, alt, fallbackUrl } for a moment, for callers that build their own markup. */
export function bodiInfo(moment, { size = 96, format = 'auto' } = {}) {
  const r = resolveMoment(moment);
  if (!r) return null;
  return {
    id: r.primary,
    key: r.key,
    url: pick(r.primary, size, format),
    alt: manifest.assets[r.primary].alt,
    fallbackUrl: r.fallback ? pick(r.fallback, size, format) : '',
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** An <img> string, for content scripts and templates. */
export function bodiHTML(moment, { size = 96, cls = 'bodi-img', alt } = {}) {
  const i = bodiInfo(moment, { size });
  if (!i) return '';
  return `<img class="${cls}" src="${esc(i.url)}" alt="${esc(alt != null ? alt : i.alt)}" width="${size}" height="${size}" decoding="async">`;
}

/** Idle bob for anything made with bodiHTML(). Reduced motion turns it off. */
export const BODI_CSS = `
.bodi-img{display:block;object-fit:contain;transform-origin:50% 100%;animation:bodi-bob 3.2s ease-in-out infinite}
@keyframes bodi-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3%)}}
@media (prefers-reduced-motion:reduce){.bodi-img{animation:none}}`;

const Base = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

class BodiSprite extends Base {
  static get observedAttributes() { return ['moment', 'size', 'alt', 'still']; }

  connectedCallback() {
    if (!this._root) {
      this._root = this.attachShadow({ mode: 'open' });
      this._root.innerHTML = `<style>
        :host{display:inline-block;line-height:0;width:var(--s,96px);height:var(--s,96px);vertical-align:middle}
        .b{width:100%;height:100%;transform-origin:50% 100%;animation:bob 3.2s ease-in-out infinite}
        :host([still]) .b{animation:none}
        img{display:block;width:100%;height:100%;object-fit:contain;transform-origin:50% 100%}
        @keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3%)}}
        @media (prefers-reduced-motion:reduce){.b{animation:none}}
      </style><div class="b"><img part="img" decoding="async" draggable="false"></div>`;
      this._img = this._root.querySelector('img');
      this._img.addEventListener('error', () => this._fallback());
    }
    ready.then(() => { if (this.isConnected) this._render(false); });
  }

  attributeChangedCallback(name, oldV, newV) {
    if (!this.isConnected || !this._img || !manifest || oldV === newV) return;
    this._render(name === 'moment');
  }

  _fallback() {
    const r = resolveMoment(this.getAttribute('moment'));
    if (!r || !r.fallback || this._usedFallback) return;
    this._usedFallback = true;
    this._img.src = pick(r.fallback, this._size(), 'auto');
  }

  _size() { return Math.max(16, parseInt(this.getAttribute('size'), 10) || 96); }

  _render(pop) {
    const size = this._size();
    this.style.setProperty('--s', size + 'px');
    this._usedFallback = false;
    const m = this.getAttribute('moment');
    const r = resolveMoment(m);
    const img = this._img;
    if (!r) { img.removeAttribute('src'); img.alt = ''; return; }
    const id = r.primary;
    const f = manifest.assets[id].files;
    const ext = 'webp';
    const one = size <= 128 ? f[ext + '256'] : size <= 256 ? f[ext + '256'] : f[ext + '512'];
    img.width = img.height = size;
    // lazy by default: the page opts a sprite out with loading="eager" (hero) so it is not deferred
    img.loading = this.getAttribute('loading') === 'eager' ? 'eager' : 'lazy';
    if (size > 128 && size <= 256) img.srcset = `${new URL(f[ext + '256'], BASE).href} 1x, ${new URL(f[ext + '512'], BASE).href} 2x`;
    else img.removeAttribute('srcset');
    img.src = new URL(one, BASE).href;
    img.alt = this.hasAttribute('alt') ? this.getAttribute('alt') : manifest.assets[id].alt;
    this.dataset.asset = id;
    if (pop && !REDUCED() && img.animate) {
      img.animate(
        [{ transform: 'scale(.86)' }, { transform: 'scale(1.07)', offset: 0.55 }, { transform: 'scale(1)' }],
        { duration: 300, easing: 'cubic-bezier(.3,1.4,.5,1)' }
      );
    }
  }
}

if (typeof customElements !== 'undefined' && customElements && !customElements.get('bodi-sprite')) {
  customElements.define('bodi-sprite', BodiSprite);
}
