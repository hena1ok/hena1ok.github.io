// Drawn sample face (so every flow works without a camera) and the camera stage.
import { h } from '../../kit/dom.js';

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs) { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; }

/** A simple illustrated face. Same seed gives the same colours; blink=true draws closed eyes. */
export function sampleFace(seedStr, blink = false) {
  const hue = [...String(seedStr)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  const skin = ['#a86b45', '#8d5a3b', '#c48a5c', '#6e4630'][hue % 4];
  const svg = el('svg', { viewBox: '0 0 200 150', width: '100%', height: '100%', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMidYMid slice' });
  svg.append(
    el('rect', { width: 200, height: 150, fill: `hsl(${hue} 28% 16%)` }),
    el('ellipse', { cx: 100, cy: 168, rx: 62, ry: 42, fill: `hsl(${(hue + 180) % 360} 32% 38%)` }),
    el('rect', { x: 90, y: 104, width: 20, height: 24, fill: skin }),
    el('ellipse', { cx: 100, cy: 74, rx: 38, ry: 45, fill: skin }),
    el('path', { d: 'M62 70 Q64 26 100 27 Q137 26 138 70 Q133 45 100 44 Q68 45 62 70Z', fill: '#1c1410' }));
  for (const x of [85, 115]) {
    if (blink) svg.append(el('rect', { x: x - 7, y: 73, width: 14, height: 2.4, rx: 1.2, fill: '#1f2937' }));
    else svg.append(el('ellipse', { cx: x, cy: 74, rx: 6, ry: 4.2, fill: '#fff' }), el('circle', { cx: x, cy: 74, r: 2.7, fill: '#1f2937' }));
  }
  svg.append(el('path', { d: 'M98 80 Q95 91 100 93', stroke: 'rgba(0,0,0,.35)', 'stroke-width': 2.2, fill: 'none' }),
    el('path', { d: 'M88 102 Q100 109 112 102', stroke: '#5b2a1a', 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round' }));
  return h('div', { class: 'ec-face' }, svg);
}

/** The 4:3 stage that shows the sample face or the camera preview. */
export function stage(content, big = false) {
  return h('div', { class: 'ec-stage' + (big ? ' big' : '') }, content);
}
export const placeholder = text => h('p', { class: 'ec-stage-msg' }, text);
export const cameraVideo = () => h('video', { playsinline: true, muted: true, autoplay: true, 'aria-label': 'Camera preview' });
