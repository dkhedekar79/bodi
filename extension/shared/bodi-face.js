// Bodi, 2D. Five face states that match src/bodi3d.js: watch, setup, nudge, lock, proud.
(function (g) {
  let n = 0;
  const DARK = '#1A0F0A';
  const STATES = {
    //          eye height, eye lift, brow tilt (0 = none), mouth
    watch: { ry: 8.5, brow: 0, mouth: 'M51 71 Q60 78 69 71' },
    setup: { ry: 9, brow: 0, mouth: 'M49 70 Q60 80 71 70', lift: -1 },
    nudge: { ry: 7, brow: 3, mouth: 'M53 73 Q60 74 67 73' },
    lock: { ry: 4.6, brow: 6, mouth: 'M52 75 Q60 70 68 75' },
    proud: { happy: true, brow: 0, mouth: 'M46 68 Q60 86 74 68' },
  };

  function svg(state, opts) {
    const s = STATES[state] || STATES.watch;
    const o = opts || {};
    const id = 'bf' + ++n;
    const size = o.size || 80;
    const lift = s.lift || 0;
    const eyes = [42, 78].map((x) => {
      if (s.happy) {
        return `<path d="M${x - 6.5} 55 Q${x} 45 ${x + 6.5} 55" fill="none" stroke="${DARK}" stroke-width="3.6" stroke-linecap="round"/>`;
      }
      const cy = 53 + lift;
      return `<ellipse cx="${x}" cy="${cy}" rx="5.6" ry="${s.ry}" fill="${DARK}" class="bf-eye"/>` +
        `<circle cx="${x + 1.8}" cy="${cy - s.ry * 0.5}" r="1.9" fill="#fff"/>` +
        `<circle cx="${x - 1.6}" cy="${cy + s.ry * 0.45}" r=".9" fill="#fff"/>`;
    }).join('');
    const brows = s.brow
      ? [[42, 1], [78, -1]].map(([x, d]) =>
          `<path d="M${x - 8} ${40 - d * s.brow * 0.5} L${x + 8} ${40 + d * s.brow * 0.5}" stroke="${DARK}" stroke-width="3" stroke-linecap="round"/>`).join('')
      : '';
    return `<svg class="bodi-svg bodi-${state}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="Bodi">` +
      `<defs>` +
      `<radialGradient id="${id}b" cx=".34" cy=".26" r=".95"><stop offset="0" stop-color="#FF9A5A"/><stop offset=".5" stop-color="#FF5A1F"/><stop offset="1" stop-color="#D93E0B"/></radialGradient>` +
      `<radialGradient id="${id}c"><stop offset="0" stop-color="#FF7896" stop-opacity=".7"/><stop offset="1" stop-color="#FF7896" stop-opacity="0"/></radialGradient>` +
      `</defs>` +
      `<ellipse cx="60" cy="113" rx="34" ry="5" fill="#14407A" opacity=".18"/>` +
      `<path d="M60 8C88 8 106 30 108 62C110 88 100 108 78 110L42 110C20 108 10 88 12 62C14 30 32 8 60 8Z" fill="url(#${id}b)"/>` +
      `<ellipse cx="42" cy="26" rx="17" ry="9" fill="#fff" opacity=".3" transform="rotate(-24 42 26)"/>` +
      `<ellipse cx="28" cy="66" rx="10" ry="6.5" fill="url(#${id}c)"/><ellipse cx="92" cy="66" rx="10" ry="6.5" fill="url(#${id}c)"/>` +
      brows + eyes +
      `<path d="${s.mouth}" fill="none" stroke="${DARK}" stroke-width="3.2" stroke-linecap="round"/>` +
      `</svg>`;
  }

  g.BodiFace = { svg, states: Object.keys(STATES) };
})(typeof globalThis !== 'undefined' ? globalThis : this);
