/**
 * Dibujo de las escenas de cocina del seguimiento estilo ticket: port fiel del
 * prototipo abg5 (aprobado por Pedro 2026-12-08). Devuelve el SVG como texto
 * para UNA escena (solo se monta la del estado actual).
 *
 * Reglas del dibujo (no romper):
 * - Caja 716×472. Contorno de tinta firme (3.2), rellenos planos.
 * - Solo los elementos con clase "a" se mueven por CSS, y nunca llevan atributo
 *   transform (las envolturas estáticas usan sc()).
 * - Todo texto que viene de datos (nombres, número, restaurante) pasa por esc().
 * - Los ids del SVG llevan prefijo "ks-" (los patrones y clips son globales al documento).
 */
import type { KitchenSceneId, PackUnit, ScenePlan, StationId, TrackerPackaging } from '@/lib/kitchen-scene';

export interface DrawInput {
  scene: KitchenSceneId;
  delivery: boolean;
  plan: ScenePlan;
  pk: TrackerPackaging;
  restaurantName: string;
  logoUrl: string | null;
  /** Nombre del cliente en mayúsculas para las etiquetas ('' = solo el número). */
  label: string;
  /** Número corto ("042"). */
  num: string;
  /** Hora real de retiro para el sello PICKED UP (null = sin hora: no hubo toque real). */
  pickedTime: string | null;
  /** Número de la puerta, de la dirección real (null = placa vacía). */
  houseNumber: string | null;
  en: boolean;
  /** Confeti una vez, solo al pasar en vivo a "entregado". */
  confetti: boolean;
}

/** El nombre impreso en la bolsa, en 3 renglones como mucho y sin perder palabras:
 *  una palabra corta ("LA", "DEL", "THE") va con la siguiente y lo que sobra se
 *  junta en el último renglón ("La Casa del Sabor" → LA CASA / DEL SABOR). */
export function bagLines(name: string): string[] {
  const words = name.toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length <= 3) return words;
  const lines: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    lines.push(w.length <= 3 && i + 1 < words.length ? `${w} ${words[++i]}` : w);
  }
  return lines.length <= 3 ? lines : [...lines.slice(0, 2), lines.slice(2).join(' ')];
}

const INK = '#1d1b18', PAPER = '#fffdf7', RED = '#c8152a';
const BUN = '#e3a456', BUN_HI = '#f6d08c', TOAST = '#a65a22', CHEESE = '#f4b52c', CHEESE_HI = '#ffd978';
const KR = '#c98f4f', KR_HI = '#e6b97f', KR_TOP = '#dba566', KR_IN = '#7a4e26';
const SLATE = '#4d5a60', PANTS = '#2a2825', SKIN = '#c98b62';
const TY_RED = '#d71920';
const O = (w = 3.2) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const f1 = (n: number) => Math.round(n * 10) / 10;

export const esc = (t: string): string => t.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);

type Pt = [number, number];
type Wisp = [number, number, number, number];

const sc = (x: number, y: number, k: number, inner: string) => `<g transform="translate(${f1(x)} ${f1(y)}) scale(${k}) translate(${f1(-x)} ${f1(-y)})">${inner}</g>`;

/* condensed text that looks the same in Chromium and WebKit: no letter-spacing / font-stretch; each word is its own
   run fitted with textLength (engines squeeze a space inside a textLength run differently), so the gap is ours. */
function fitText(cx: number, y: number, w: number, str: string, attrs: string, adj = 'spacingAndGlyphs'): string {
  const words = str.split(' ').filter(Boolean), chars = words.reduce((a, t) => a + t.length, 0);
  if (!chars) return '';
  const u = w / (chars + 0.6 * (words.length - 1));
  let x = cx - w / 2;
  return words.map((t) => {
    const tw = t.length * u, r = `<text x="${f1(x)}" y="${f1(y)}" textLength="${f1(tw)}" lengthAdjust="${adj}" ${attrs}>${esc(t)}</text>`;
    x += tw + 0.6 * u;
    return r;
  }).join('');
}
/* marker lettering (Permanent Marker) centred; a long name is fitted to maxW instead of overflowing the label */
function mk(cx: number, y: number, str: string, fs: number, maxW: number): string {
  if (!str) return '';
  const fit = str.length * fs * 0.6 > maxW ? ` textLength="${f1(maxW)}" lengthAdjust="spacingAndGlyphs"` : '';
  return `<text x="${f1(cx)}" y="${f1(y)}" text-anchor="middle" class="mk" font-size="${fs}" fill="${INK}"${fit}>${esc(str)}</text>`;
}
const dropIn = (anim: boolean, d: number, inner: string, cls = 'ct') => (anim ? `<g class="${cls} a" style="--d:${f1(d)}">${inner}</g>` : inner);

/* ═════════ THE LINE ═════════ */
const SEEDS: Array<[number, number, number]> = [[-0.58, 0.42, -38], [-0.3, 0.74, -14], [0.04, 0.82, 8], [0.36, 0.7, 28], [0.64, 0.4, 44], [-0.42, 0.2, -24], [-0.08, 0.46, -4], [0.24, 0.38, 18], [0.5, 0.14, 34]];
function crown(cx: number, by: number, w: number, h: number, toastCls: string | null): string {
  const dome = `M${cx - w} ${by}C${cx - w} ${f1(by - h * 0.72)} ${f1(cx - w * 0.56)} ${by - h} ${cx} ${by - h}C${f1(cx + w * 0.56)} ${by - h} ${cx + w} ${f1(by - h * 0.72)} ${cx + w} ${by}Z`;
  const k = w / 38;
  let s = `<path d="${dome}" fill="${BUN}"/>`;
  if (toastCls !== null) s += `<path class="${toastCls}" d="M${cx - w + 0.5} ${by}V${by - 7}H${cx + w - 0.5}V${by}Z" fill="${TOAST}"/>`;
  s += `<path d="M${f1(cx - w * 0.7)} ${f1(by - h * 0.5)}C${f1(cx - w * 0.62)} ${f1(by - h * 0.8)} ${f1(cx - w * 0.34)} ${f1(by - h * 0.9)} ${f1(cx - w * 0.1)} ${f1(by - h * 0.9)}" stroke="${BUN_HI}" stroke-width="${f1(5 * k)}" fill="none" stroke-linecap="round"/>`;
  s += SEEDS.map(([fx, fy, r]) => {
    const x = f1(cx + fx * w), y = f1(by - 6 - fy * (h - 8));
    return `<ellipse cx="${x}" cy="${y}" rx="${f1(3.3 * k)}" ry="${f1(1.6 * k)}" fill="#fff4dc" stroke="#b9772f" stroke-width=".9" transform="rotate(${r} ${x} ${y})"/>`;
  }).join('');
  s += `<path d="${dome}" fill="none" ${O()}/>`;
  return s;
}
function pattyPuck(cx: number, by: number): string {
  const t = by - 24;
  return `<path d="M${cx - 40} ${t}V${by - 9}A40 9 0 0 0 ${cx + 40} ${by - 9}V${t}Z" fill="#552c19" ${O()}/>
    <path d="M${cx - 31} ${by - 13}l2 6M${cx - 18} ${by - 10}l-1 6M${cx - 4} ${by - 9}l2 6M${cx + 10} ${by - 9}l-1 6M${cx + 24} ${by - 11}l2 6M${cx + 34} ${by - 14}l-1 5" stroke="#33190c" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M${cx - 39} ${by - 18}Q${cx} ${by - 7} ${cx + 39} ${by - 18}" stroke="#7a4426" stroke-width="2" fill="none" opacity=".8"/>
    <ellipse cx="${cx}" cy="${t}" rx="40" ry="9" fill="#7c4428" ${O()}/>
    <path d="M${cx - 30} ${t + 2}q4-2 8 0M${cx + 22} ${t + 3}q4-2 8 0M${cx - 14} ${t + 5}q3-2 6 0M${cx + 8} ${t + 5}q3-2 6 0" stroke="#55301b" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
}
function cheeseOnPuck(cx: number, by: number, k: number): string {
  const t = by - 24, bx = cx + k;
  const fresh = `M${bx} ${t - 13}L${cx + 44} ${t - 1}L${cx + 2 - k * 0.4} ${t + 11}L${cx - 44} ${t + 1}Z`;
  const melted = `M${bx} ${t - 13}L${cx + 40} ${t - 3}Q${cx + 45} ${t - 1} ${cx + 45} ${t + 5}L${cx + 44} ${t + 14}Q${cx + 41} ${t + 19} ${cx + 38} ${t + 14}L${cx + 36} ${t + 5}L${cx + 12 - k * 0.4} ${t + 10}L${cx + 11 - k * 0.4} ${t + 21}Q${cx + 5 - k * 0.4} ${t + 29} ${cx - 1 - k * 0.4} ${t + 21}L${cx - 2 - k * 0.4} ${t + 10}L${cx - 35} ${t + 5}L${cx - 37} ${t + 12}Q${cx - 41} ${t + 17} ${cx - 44} ${t + 12}L${cx - 45} ${t + 3}Q${cx - 45} ${t - 1} ${cx - 40} ${t - 2}Z`;
  return `<g class="chz a"><path class="chzF" d="${fresh}" fill="${CHEESE}" ${O(2.8)}/>
    <g class="chzM"><path d="${melted}" fill="${CHEESE}" ${O(2.8)}/>
    <path d="M${cx - 32} ${t - 1}L${bx - 4} ${t - 9}" stroke="${CHEESE_HI}" stroke-width="3.4" fill="none" stroke-linecap="round"/>
    <path d="M${cx + 40} ${t + 4}V${t + 11}M${cx + 5 - k * 0.4} ${t + 13}V${t + 20}M${cx - 41} ${t + 5}V${t + 11}" stroke="#e39d1c" stroke-width="2.4" stroke-linecap="round"/></g></g>`;
}
function grillPatty(cx: number, by: number, d: number, flip: boolean): string {
  return `<g class="ck a" style="--d:${d}"><ellipse cx="${cx}" cy="${by - 5}" rx="47" ry="8" fill="#0f0c0a" opacity=".6"/>
    <g class="${flip ? 'flipP a' : ''}">${pattyPuck(cx, by)}</g>${cheeseOnPuck(cx, by, flip ? -8 : 6)}</g>`;
}
function spatula(): string {
  return `<g class="spat a"><path d="M278 296L340 292L347 314L283 320Z" fill="#c9c3b8" ${O()}/>
    <path d="M281 300L284 316" stroke="#f4f1ea" stroke-width="3" stroke-linecap="round"/>
    <path d="M296 300L334 297.5M297 306L336 303.5M298 312L338 309.5" stroke="#4d4842" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M346 304L362 309L376 316" stroke="${INK}" stroke-width="5.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M378 317L432 339" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>
    <circle cx="394" cy="323.5" r="2.2" fill="#d9d4cb"/><circle cx="414" cy="331.5" r="2.2" fill="#d9d4cb"/></g>`;
}
function wisps(list: Wisp[], color: string): string {
  return list.map(([x, y, d, o]) => `<path class="a" style="--d:${d}s;--o:${o || 0.7}" d="M${x} ${y}c-9-12 9-21 0-33c-9-12 9-21 0-33" stroke="${color}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`).join('');
}
/* stations: local box x 0..w, sits on the counter line y=316, cut by the pass shelf at y≈412 */
function counter(w: number, label: string, lx: number): string {
  return `<rect x="-3" y="316" width="${w + 6}" height="12" rx="3" fill="#e6e1d8" ${O()}/>
    <rect x="0" y="328" width="${w}" height="110" fill="#bcb5a9" ${O()}/>
    <path d="M12 342H${w - 12}M12 349H${w - 12}" stroke="#aaa194" stroke-width="1.6"/>
    <rect x="${lx}" y="366" width="${f1(label.length * 12.4 + 22)}" height="28" rx="3" fill="${PAPER}" ${O(2.4)}/>
    ${fitText(lx + (label.length * 12.4 + 22) / 2, 385.5, label.length * 12.4 - 3, label, `font-size="17" font-weight="700" fill="${INK}"`)}`;
}
/* Plancha de desayuno: huevos fritos, bacon, omelette y sándwich a la plancha (centro abajo en cx, by). */
function friedEgg(cx: number, by: number): string {
  return `<path d="M${cx - 40} ${by - 7}C${cx - 42} ${by - 17} ${cx - 20} ${by - 22} ${cx - 4} ${by - 19}C${cx + 14} ${by - 25} ${cx + 40} ${by - 19} ${cx + 40} ${by - 9}C${cx + 40} ${by - 1} ${cx + 14} ${by + 1} ${cx - 2} ${by - 1}C${cx - 22} ${by + 2} ${cx - 38} ${by + 1} ${cx - 40} ${by - 7}Z" fill="#fbf6ea" ${O(2.6)}/>
    <path d="M${cx - 30} ${by - 5}C${cx - 18} ${by - 2} ${cx + 18} ${by - 2} ${cx + 30} ${by - 6}" stroke="#e6d7b4" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <ellipse cx="${cx - 3}" cy="${by - 12}" rx="12" ry="7.5" fill="#f39c1e" ${O(2.4)}/><ellipse cx="${cx - 7}" cy="${by - 14}" rx="4" ry="2.2" fill="#ffd36b"/>`;
}
function baconStrips(cx: number, by: number): string {
  const strip = (y: number) => {
    const d = `M${cx - 44} ${y}q11 -9 22 0t22 0t22 0t22 0`;
    return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#b0442b" stroke-width="8" stroke-linecap="round"/>
      <path d="M${cx - 42} ${y - 1}q11 -9 22 0t22 0t22 0t20 0" fill="none" stroke="#f2b38e" stroke-width="2.4" stroke-linecap="round"/>`;
  };
  return strip(by - 6) + strip(by - 24);
}
function omelette(cx: number, by: number): string {
  return `<path d="M${cx - 50} ${by - 6}C${cx - 46} ${by - 36} ${cx + 46} ${by - 36} ${cx + 50} ${by - 6}C${cx + 26} ${by + 2} ${cx - 26} ${by + 2} ${cx - 50} ${by - 6}Z" fill="#f2c14e" ${O()}/>
    <path d="M${cx - 36} ${by - 15}C${cx - 24} ${by - 29} ${cx + 24} ${by - 29} ${cx + 36} ${by - 15}" stroke="#ffe08a" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M${cx - 20} ${by - 11}h.1M${cx + 4} ${by - 19}h.1M${cx + 24} ${by - 10}h.1M${cx - 6} ${by - 7}h.1" stroke="#d08d2a" stroke-width="4" stroke-linecap="round"/>`;
}
function grilledSandwich(cx: number, by: number): string {
  return `<path d="M${cx - 42} ${by - 14}H${cx + 42}L${cx + 40} ${by - 2}H${cx - 40}Z" fill="#c98a3e" ${O(2.6)}/>
    <path d="M${cx - 40} ${by - 17}H${cx + 40}L${cx + 34} ${by - 9}Q${cx + 30} ${by - 2} ${cx + 26} ${by - 10}H${cx - 10}Q${cx - 14} ${by - 3} ${cx - 18} ${by - 11}L${cx - 40} ${by - 12}Z" fill="${CHEESE}" ${O(2.4)}/>
    <path d="M${cx - 42} ${by - 30}Q${cx - 42} ${by - 35} ${cx - 36} ${by - 35}H${cx + 36}Q${cx + 42} ${by - 35} ${cx + 42} ${by - 30}V${by - 18}H${cx - 42}Z" fill="#e2a95a" ${O(2.6)}/>
    <path d="M${cx - 26} ${by - 32}l9 11M${cx - 5} ${by - 32}l9 11M${cx + 16} ${by - 32}l9 11" stroke="#8a4a1a" stroke-width="3" stroke-linecap="round"/>`;
}
const griddleShadow = (cx: number, by: number, rx = 46) => `<ellipse cx="${cx}" cy="${by - 3}" rx="${rx}" ry="8" fill="#0f0c0a" opacity=".55"/>`;
function sizzle(): string {
  const sparks: Array<[number, number, number, number, number]> = [[62, 300, -14, -22, 1.3], [150, 298, 12, -26, 1.55], [248, 292, 14, -22, 1.45], [116, 302, 4, -28, 2.2], [232, 298, -12, -24, 2.5]];
  return sparks.map(([x, y, dx, dy, d]) => `<circle class="spk a" style="--dx:${dx}px;--dy:${dy}px;--d:${d}" cx="${x}" cy="${y}" r="2.4" fill="#ffe1a0"/>`).join('');
}
function drawGriddle(cats: ScenePlan['cats'], cook: boolean, label: string): string {
  let s = `<rect x="0" y="222" width="430" height="40" rx="3" fill="#cfc8bc" ${O()}/>
    <path d="M10 239H420" stroke="#b5ad9f" stroke-width="2"/>
    <path d="M12 260H418L430 318H0Z" fill="#34302c" ${O()}/>
    <path class="gglow" d="M12 260H418L430 318H0Z" fill="url(#ks-gGlow)"/>
    <path d="M44 274H150M206 268H292M122 304H246M300 292H392M30 296H70" stroke="#47423d" stroke-width="2.4" stroke-linecap="round"/>
    ${counter(430, label, 300)}`;
  [58, 146, 234].forEach((x) => {
    s += `<circle cx="${x}" cy="380" r="19" fill="#e4dfd6" ${O(2.4)}/>
      <g class="knob a"><circle cx="${x}" cy="380" r="13" fill="${INK}"/><rect x="${x - 2}" y="368" width="4" height="11" rx="2" fill="${PAPER}"/></g>
      <circle class="pilotH" cx="${x + 31}" cy="364" r="11" fill="url(#ks-pilotG)"/><circle class="pilot" cx="${x + 31}" cy="364" r="4.5" ${O(2)}/>`;
  });
  if (!cook) return s;
  if (cats.has('burgers')) {
    s += `<g class="ck a" style="--d:.9">${crown(304, 284, 36, 32, 'toast')}</g><g class="ck a" style="--d:1">${crown(378, 280, 34, 30, 'toast')}</g>`;
    s += grillPatty(104, 308, 0.6, false) + grillPatty(206, 302, 0.75, true);
    s += `<g class="ck a" style="--d:.2">${spatula()}</g>`;
    const sparks: Array<[number, number, number, number, number]> = [[62, 300, -14, -22, 1.3], [150, 298, 12, -26, 1.55], [168, 296, -10, -30, 1.9], [248, 292, 14, -22, 1.45], [116, 302, 4, -28, 2.2], [232, 298, -12, -24, 2.5]];
    s += sparks.map(([x, y, dx, dy, d]) => `<circle class="spk a" style="--dx:${dx}px;--dy:${dy}px;--d:${d}" cx="${x}" cy="${y}" r="2.4" fill="#ffe1a0"/>`).join('');
    s += `<g class="stm">${wisps([[96, 266, 0, 0.75], [208, 260, -1.3, 0.7], [300, 244, -2.4, 0.55], [376, 240, -0.7, 0.5]], '#9d917e')}</g>`;
  } else if (cats.has('pancakes') || cats.has('french-toast')) {
    // three pancakes: batter bubbles on top, the spatula flips the middle one once
    const cake = (cx: number, by: number) => `<path d="M${cx - 44} ${by - 10}V${by - 3}Q${cx} ${by + 9} ${cx + 44} ${by - 3}V${by - 10}Z" fill="#b8742c" ${O()}/>
      <ellipse cx="${cx}" cy="${by - 10}" rx="44" ry="10" fill="#efc16f" ${O()}/>
      <path d="M${cx - 22} ${by - 12}h.1M${cx - 6} ${by - 8}h.1M${cx + 12} ${by - 13}h.1M${cx + 26} ${by - 9}h.1M${cx - 30} ${by - 8}h.1" stroke="#c98d3f" stroke-width="4" stroke-linecap="round"/>`;
    s += `<g class="ck a" style="--d:.5"><ellipse cx="96" cy="304" rx="50" ry="9" fill="#0f0c0a" opacity=".55"/>${cake(96, 306)}</g>
      <g class="ck a" style="--d:.65"><ellipse cx="206" cy="298" rx="50" ry="9" fill="#0f0c0a" opacity=".55"/><g class="flipP a">${cake(206, 300)}</g></g>
      <g class="ck a" style="--d:.8"><ellipse cx="318" cy="292" rx="50" ry="9" fill="#0f0c0a" opacity=".55"/>${cake(318, 294)}</g>`;
    s += `<g class="ck a" style="--d:.2">${spatula()}</g>`;
    s += `<g class="stm">${wisps([[96, 268, 0, 0.7], [206, 262, -1.3, 0.65], [318, 256, -2.4, 0.55]], '#9d917e')}</g>`;
  } else if (cats.has('eggs') || cats.has('omelettes')) {
    // two eggs and bacon; with an omelette in the order it takes the middle spot and gets the flip
    s += `<g class="ck a" style="--d:.5">${griddleShadow(96, 306)}${friedEgg(96, 306)}</g>`;
    s += cats.has('omelettes')
      ? `<g class="ck a" style="--d:.65">${griddleShadow(206, 300, 50)}<g class="flipP a">${omelette(206, 300)}</g></g>`
      : `<g class="ck a" style="--d:.65">${griddleShadow(206, 300)}${friedEgg(206, 300)}</g>`;
    s += `<g class="ck a" style="--d:.8">${griddleShadow(318, 290)}${baconStrips(318, 290)}</g>`;
    s += `<g class="ck a" style="--d:.2">${spatula()}</g>` + sizzle();
    s += `<g class="stm">${wisps([[96, 268, 0, 0.7], [206, 262, -1.3, 0.65], [318, 252, -2.4, 0.55]], '#9d917e')}</g>`;
  } else if (cats.has('hot-sandwiches')) {
    // two sandwiches pressed on the flat-top, the spatula turns one
    s += `<g class="ck a" style="--d:.5">${griddleShadow(110, 306)}${grilledSandwich(110, 306)}</g>`;
    s += `<g class="ck a" style="--d:.7">${griddleShadow(236, 300)}<g class="flipP a">${grilledSandwich(236, 300)}</g></g>`;
    s += `<g class="ck a" style="--d:.2">${spatula()}</g>` + sizzle();
    s += `<g class="stm">${wisps([[110, 266, 0, 0.7], [236, 260, -1.3, 0.65]], '#9d917e')}</g>`;
  }
  return s;
}
function drawKettle(cook: boolean, label: string): string {
  return `<rect x="0" y="222" width="200" height="40" rx="3" fill="#cfc8bc" ${O()}/>
    <path d="M12 262H188L200 316H0Z" fill="#34302c" ${O()}/>
    ${counter(200, label, 52)}
    <path d="M36 304H164" stroke="#5a544c" stroke-width="7" stroke-linecap="round"/>
    <rect x="24" y="190" width="12" height="16" rx="4" fill="#9a958c" ${O(2.4)}/><rect x="164" y="190" width="12" height="16" rx="4" fill="#9a958c" ${O(2.4)}/>
    <path d="M34 176H166V292Q166 302 156 302H44Q34 302 34 292Z" fill="#cfcac1" ${O()}/>
    <path d="M48 190V286" stroke="#f1eee8" stroke-width="5" stroke-linecap="round"/>
    <path d="M140 186V292" stroke="#000" stroke-opacity=".12" stroke-width="16"/>
    <path d="M34 176H166" stroke="${INK}" stroke-width="3.2"/>
    <path d="M30 172L120 160L124 170L34 182Z" fill="#bdb7ad" ${O(2.6)}/><rect x="66" y="156" width="22" height="9" rx="3" fill="${INK}" transform="rotate(-7 77 160)"/>
    <path d="M140 180L176 112" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M140 180L176 112" stroke="#d9d4cb" stroke-width="4" stroke-linecap="round"/>
    ${cook ? `<g class="stm">${wisps([[130, 164, -0.4, 0.8], [150, 160, -1.8, 0.7], [112, 166, -2.9, 0.6]], '#9d917e')}</g>` : ''}`;
}
function shakeGlass(cx: number, by: number, clipId: string): string {
  const bowl = `M${cx - 13} ${by - 24}C${cx - 24} ${by - 60} ${cx - 30} ${by - 104} ${cx - 27} ${by - 146}H${cx + 27}C${cx + 30} ${by - 104} ${cx + 24} ${by - 60} ${cx + 13} ${by - 24}Z`;
  return `<clipPath id="${clipId}"><path d="${bowl}"/></clipPath>
    <path d="M${cx - 24} ${by - 1}Q${cx - 24} ${by - 9} ${cx - 6} ${by - 10}H${cx + 6}Q${cx + 24} ${by - 9} ${cx + 24} ${by - 1}Z" fill="#e7ecea" ${O(2.6)}/>
    <rect x="${cx - 5}" y="${by - 26}" width="10" height="17" fill="#e7ecea" ${O(2.6)}/>
    <path d="${bowl}" fill="#f1f4f2" fill-opacity=".55"/>
    <path d="${bowl}" fill="none" ${O(2.8)}/>
    <path d="M${cx - 17} ${by - 132}C${cx - 19} ${by - 104} ${cx - 16} ${by - 76} ${cx - 9} ${by - 46}" stroke="#fff" stroke-width="3.6" fill="none" stroke-linecap="round" opacity=".85"/>`;
}
function drawBar(cats: ScenePlan['cats'], cook: boolean, en: boolean): string {
  if (cats.has('coffee') && !cats.has('shakes')) {
    // coffee: a brewer with a glass carafe on the warmer + a stack of paper cups
    return counter(230, en ? 'COFFEE' : 'CAFÉ', 64) + `<path d="M70 120H200V316H182V150H88V160H70Z" fill="#3a3733" ${O()}/>
      <rect x="70" y="112" width="134" height="16" rx="4" fill="#4a4641" ${O(2.6)}/>
      <rect x="96" y="160" width="60" height="22" rx="3" fill="#2a2724" ${O(2.4)}/><path d="M118 182v8M134 182v8" stroke="${INK}" stroke-width="3"/>
      <circle cx="190" cy="132" r="3.4" fill="#ff5a2a"/>
      <rect x="82" y="304" width="92" height="12" rx="3" fill="#2a2724" ${O(2.4)}/>
      <path d="M96 216H150L160 236Q170 270 156 300H94Q80 270 90 236Z" fill="#e8eeee" fill-opacity=".7" ${O(2.8)}/>
      <path d="M90 246Q84 272 96 298H154Q166 272 160 246Z" fill="#4a2a14"/>
      <path d="M90 246Q84 272 96 298H154Q166 272 160 246" fill="none" ${O(2.6)}/>
      <path d="M150 222L172 228V262L160 266" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M102 230L98 280" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>
      <path d="M8 316L14 232H44L50 316Z" fill="${PAPER}" ${O(2.6)}/><path d="M12 262H46M10 290H48" stroke="#d9cfbd" stroke-width="2.4"/>
      ${cook ? `<g class="stm">${wisps([[124, 214, -0.6, 0.75], [112, 210, -2, 0.6]], '#9d917e')}</g>` : ''}`;
  }
  let s = counter(230, en ? 'SHAKES' : 'MALTEADAS', 64);
  // spindle mixer (red enamel + chrome)
  s += `<rect x="94" y="302" width="114" height="14" rx="7" fill="${RED}" ${O()}/>
    <rect x="176" y="148" width="24" height="158" rx="6" fill="${RED}" ${O()}/>
    <path d="M184 162V292" stroke="#e8606e" stroke-width="3" stroke-linecap="round"/>
    <g class="tin a"><rect x="118" y="174" width="6" height="48" fill="#d9d4cb" ${O(2)}/>
      <path d="M92 218H150L144 298H98Z" fill="#d4cfc5" ${O()}/>
      <rect x="88" y="209" width="66" height="10" rx="3" fill="#eeeae3" ${O(2.6)}/>
      <path d="M105 226L103 290" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/></g>
    <rect x="148" y="247" width="30" height="8" rx="2" fill="#d9d4cb" ${O(2.2)}/>
    <rect x="84" y="126" width="122" height="50" rx="24" fill="${RED}" ${O()}/>
    <path d="M100 139H186" stroke="#e8606e" stroke-width="3" stroke-linecap="round"/>
    <rect x="128" y="126" width="9" height="50" fill="#eeeae3" ${O(2.2)}/>
    <rect x="156" y="113" width="10" height="14" rx="2" fill="${INK}"/>
    <path class="whirr" d="M74 136q-9 15 0 30M62 128q-14 23 0 46" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
  s += `<g class="barglass"><g transform="translate(42 316) scale(.74) translate(-42 -316)">${shakeGlass(42, 316, 'ks-clipBar')}</g></g>`;
  return s;
}
function drawFryer(cook: boolean, label: string): string {
  let s = `<rect x="0" y="222" width="176" height="40" rx="3" fill="#cfc8bc" ${O()}/>
    <path d="M12 262H164L176 316H0Z" fill="#d6d0c6" ${O()}/>
    <path d="M24 270H152L160 306H16Z" fill="#d69a2c" ${O(2.6)}/>
    <path d="M36 276H90" stroke="#f0c467" stroke-width="3" stroke-linecap="round"/>`;
  const fries: Array<[number, number, number, number]> = [[48, 256, 30, -8], [58, 252, 34, 4], [68, 254, 30, -3], [80, 250, 34, 9], [92, 255, 28, -6], [100, 252, 30, 6]];
  s += `<g>${fries.map(([x, y, len, a]) => `<rect x="${x - 4}" y="${y - len + 24}" width="8" height="${len}" rx="2.5" fill="#f2c24f" ${O(2.2)} transform="rotate(${a} ${x} ${y + 24})"/>`).join('')}
    <rect x="38" y="262" width="76" height="36" rx="2" fill="url(#ks-mesh)" ${O(2.6)}/>
    <path d="M114 268L150 246" stroke="#8f887d" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M150 246L170 234" stroke="${INK}" stroke-width="11" stroke-linecap="round"/></g>
    <path d="M18 288H158L160 306H16Z" fill="#d69a2c"/>
    <path d="M18 288H158" stroke="#b97f1d" stroke-width="2.4"/>`;
  if (cook) {
    const bub: Array<[number, number, number]> = [[30, 294, 0], [126, 296, 0.35], [138, 290, 0.7], [56, 300, 0.2], [100, 299, 0.55], [146, 301, 0.9]];
    s += bub.map(([x, y, d]) => `<circle class="bub a" style="--d:${d}" cx="${x}" cy="${y}" r="3.2" fill="#fff0c2" ${O(1.4)}/>`).join('');
  }
  s += counter(176, label, 44);
  return s;
}
function drawStub(label: string, w: number): string {
  return `<rect x="0" y="222" width="${w}" height="40" rx="3" fill="#cfc8bc" ${O()}/><path d="M12 262H${w - 12}L${w} 316H0Z" fill="#cbc4b8" ${O()}/>${counter(w, label, Math.max(8, (w - label.length * 12.4 - 22) / 2))}`;
}
/* Estaciones chicas: la base de siempre y, cocinando, lo que hay encima (antes iban vacías). */
function drawSaute(cook: boolean, label: string): string {
  let s = drawStub(label, 176) + `<rect x="22" y="212" width="116" height="10" rx="2" fill="#34302c" ${O(2.6)}/>`;
  if (!cook) return s;
  s += `<g class="ck a" style="--d:.35"><path d="M50 212q5-13 9 0M74 212q5-16 9 0M98 212q5-13 9 0" fill="#ff9a2e" stroke="#e0661b" stroke-width="1.6"/>
    <path d="M26 192Q30 212 80 212Q130 212 134 192Z" fill="#3b3733" ${O()}/>
    <path d="M134 195L172 186" stroke="${INK}" stroke-width="9" stroke-linecap="round"/>
    <ellipse cx="80" cy="192" rx="54" ry="10" fill="#5a544d" ${O()}/>
    <ellipse cx="80" cy="193" rx="44" ry="6.5" fill="#c9893f"/>
    <ellipse cx="62" cy="191" rx="10" ry="4.6" fill="#e8a37a" ${O(2)}/><ellipse cx="86" cy="194" rx="11" ry="4.8" fill="#d98c5f" ${O(2)}/><ellipse cx="104" cy="190" rx="9" ry="4.2" fill="#e8a37a" ${O(2)}/>
    <path d="M72 189h.1M96 192h.1M54 194h.1M112 194h.1" stroke="#4f7d1f" stroke-width="4" stroke-linecap="round"/></g>`;
  s += `<g class="stm">${wisps([[66, 176, -0.5, 0.7], [96, 172, -1.9, 0.6]], '#9d917e')}</g>`;
  return s;
}
function drawChargrill(cook: boolean, label: string): string {
  let s = drawStub(label, 190) + `<rect x="14" y="210" width="162" height="12" rx="2" fill="#2a2724" ${O(2.6)}/>
    <path d="M30 213V220M50 213V220M70 213V220M90 213V220M110 213V220M130 213V220M150 213V220" stroke="#5c5650" stroke-width="2.4"/>`;
  if (!cook) return s;
  s += `<g class="ck a" style="--d:.45"><path d="M40 209C34 195 60 186 92 188C124 186 146 195 140 208C132 216 50 216 40 209Z" fill="#7a3b22" ${O()}/>
    <path d="M44 205C62 212 116 212 136 204" stroke="#e8c9a2" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M58 194l13 13M82 191l13 15M106 191l13 15" stroke="#3a1a0e" stroke-width="4" stroke-linecap="round"/></g>`;
  s += `<g class="stm">${wisps([[70, 174, -0.4, 0.7], [112, 170, -1.7, 0.6]], '#8e8578')}</g>`;
  return s;
}
function drawBoard(cook: boolean, label: string): string {
  let s = drawStub(label, 176);
  if (!cook) return s;
  s += `<g class="ck a" style="--d:.4"><path d="M16 214L28 200H150L162 214Z" fill="#d9a86a" ${O()}/><path d="M16 214H162V221H16Z" fill="#b98546" ${O(2.6)}/>
    <path d="M36 207q4-11 15-7q8-8 16 0q9-4 11 7Z" fill="#7cb342" ${O(2.4)}/><path d="M48 205q8-4 16 0" stroke="#b5dc7a" stroke-width="2" fill="none" stroke-linecap="round"/>
    <ellipse cx="98" cy="206" rx="12" ry="4.6" fill="#e2453a" ${O(2.2)}/><ellipse cx="98" cy="206" rx="6.5" ry="2.2" fill="#f6a199"/>
    <path d="M118 209V199Q118 192 125 192H137Q144 192 144 199V209Z" fill="#f1dcae" ${O(2.4)}/></g>
    <g class="ck a" style="--d:.6"><path d="M70 196L120 186" stroke="#c9c3b8" stroke-width="5" stroke-linecap="round"/><path d="M120 186L140 182" stroke="${INK}" stroke-width="7" stroke-linecap="round"/></g>`;
  return s;
}
const STATION_W: Record<StationId, number> = { griddle: 430, kettle: 200, fryer: 176, bar: 230, chargrill: 190, saute: 176, board: 176 };
function drawStation(id: StationId, cats: ScenePlan['cats'], cook: boolean, en: boolean): string {
  switch (id) {
    case 'griddle': return drawGriddle(cats, cook, en ? 'GRIDDLE' : 'PLANCHA');
    case 'kettle': return drawKettle(cook, en ? 'SOUP' : 'SOPA');
    case 'fryer': return drawFryer(cook, en ? 'FRYER' : 'FREIDORA');
    case 'bar': return drawBar(cats, cook, en);
    case 'chargrill': return drawChargrill(cook, en ? 'CHAR-GRILL' : 'PARRILLA');
    case 'saute': return drawSaute(cook, en ? 'SAUTÉ' : 'SALTEADO');
    case 'board': return drawBoard(cook, en ? 'COLD BOARD' : 'FRÍOS');
  }
}
const morePill = (n: number, en: boolean) => (n > 0 ? `<g><rect x="586" y="112" width="112" height="30" rx="15" fill="${INK}"/>${fitText(642, 132.5, en ? 74 : 60, en ? `+${n} MORE` : `+${n} MÁS`, `font-size="15" font-weight="700" fill="${PAPER}"`)}</g>` : '');
function lineSVG(plan: ScenePlan, cook: boolean, en: boolean, showMore: boolean): string {
  // back wall: subway tile, hood with filters and two lamps, a shelf with squeeze bottles
  let s = `<rect width="716" height="472" fill="url(#ks-tiles)"/>
    <rect x="-4" y="0" width="724" height="86" fill="#d8d2c8"/>`;
  [24, 258, 492].forEach((x) => {
    s += `<rect x="${x}" y="34" width="200" height="40" rx="3" fill="#c5beb2" ${O(2.4)}/>`;
    for (let i = 0; i < 12; i++) s += `<path d="M${x + 14 + i * 16} 38L${x + 6 + i * 16} 70" stroke="#a79f92" stroke-width="2"/>`;
  });
  s += `<rect x="-4" y="84" width="724" height="14" fill="#b2ab9f" ${O()}/>
    <path class="cone" d="M168 104H236L330 330H74Z" fill="url(#ks-cone)"/><path class="cone" d="M480 104H548L642 330H386Z" fill="url(#ks-cone)"/>
    <rect class="hlamp" x="168" y="97" width="68" height="8" rx="3" ${O(2.2)}/><rect class="hlamp" x="480" y="97" width="68" height="8" rx="3" ${O(2.2)}/>
    <rect x="38" y="198" width="114" height="9" rx="2" fill="#dcd6cc" ${O(2.4)}/>
    <path d="M56 207v12h10M134 207v12h-10" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linejoin="round"/>
    <path d="M58 198V150Q58 142 66 142H82Q90 142 90 150V198Z" fill="${RED}" ${O()}/><rect x="62" y="130" width="24" height="13" rx="3" fill="${PAPER}" ${O(2.4)}/><path d="M71 130L74 112L77 130Z" fill="${PAPER}" ${O(2.2)}/><path d="M64 152V188" stroke="#e8606e" stroke-width="3" stroke-linecap="round"/>
    <path d="M100 198V150Q100 142 108 142H124Q132 142 132 150V198Z" fill="#f2b632" ${O()}/><rect x="104" y="130" width="24" height="13" rx="3" fill="#f2b632" ${O(2.4)}/><path d="M113 130L116 112L119 130Z" fill="#f2b632" ${O(2.2)}/><path d="M106 152V188" stroke="#ffd877" stroke-width="3" stroke-linecap="round"/>`;
  // stations, left → right, scaled to fit (anchored on the shelf line y=412)
  const gap = 22, ids = plan.stations;
  const total = ids.reduce((a, id) => a + STATION_W[id], 0) + gap * (ids.length - 1);
  const k = Math.min(1, 676 / total);
  let x = (716 - total * k) / 2;
  ids.forEach((id) => { s += `<g transform="translate(${f1(x)} ${f1(412 * (1 - k))}) scale(${k.toFixed(4)})">${drawStation(id, plan.cats, cook, en)}</g>`; x += (STATION_W[id] + gap) * k; });
  if (showMore) s += morePill(plan.moreStations, en);
  s += `<rect class="dimL" width="716" height="472" fill="#0f0d0b"/>`;
  return s;
}

/* ═════════ TO GO: packaging, driven by data ═════════ */
interface BoxPal { front: string; hi: string; top: string; inner: string; floor: string; lidIn: string; lidInF: string; lidF?: string; shade: number; foam?: boolean; clear?: boolean }
const BOXES: Record<TrackerPackaging['containers'], BoxPal> = {
  kraft: { front: KR, hi: KR_HI, top: KR_TOP, inner: KR_IN, floor: '#93602f', lidIn: '#a8733c', lidInF: '#8f5c2c', shade: 0.12 },
  foam: { front: '#f1efe8', hi: '#ffffff', top: '#faf9f4', inner: '#d3cec2', floor: '#e2ded4', lidIn: '#e6e2d8', lidInF: '#d8d3c7', shade: 0.07, foam: true },
  'black-plastic': { front: '#2c2c31', hi: '#5b5b64', top: '#dce6ea', inner: '#1d1d21', floor: '#29292e', lidIn: '#e4ecef', lidInF: '#d3dde1', lidF: '#e2eaee', shade: 0.2, clear: true },
};
const PL = { f: '#f7f9fc', back: '#e2e8ee', line: '#5e6772', fold: '#b3bfcb', shade: '#bfcbd9', op: 0.86 };
interface PaperPal { f: string; d: string; in: string; hi: string; f1: string; f2: string; ink: string }
const PAPERS: Record<'kraft' | 'paper-white', PaperPal> = {
  kraft: { f: '#d9b47c', d: '#b88c55', in: '#6b4824', hi: '#f1d6a8', f1: '#cda46b', f2: '#dcb680', ink: '#3a2414' },
  'paper-white': { f: '#f8f6f0', d: '#d3ccbf', in: '#a99f8e', hi: '#ffffff', f1: '#ebe6dc', f2: '#f3f0e9', ink: '#2b2620' },
};
const BAGW = 144, BAGH_PL = 176, BAGH_PA = 160;
const PACK_W: Record<PackUnit['pack'], number> = { clam: 180, quart: 112, shakeCup: 72, hotCup: 66 };

function burgerStack(cx: number, by: number): string {
  let ruff = '';
  for (let i = 0; i < 8; i++) ruff += 'q-6 7-12 1';
  return `<path d="M${cx - 42} ${by - 15}H${cx + 42}Q${cx + 46} ${by - 3} ${cx + 36} ${by}H${cx - 36}Q${cx - 46} ${by - 3} ${cx - 42} ${by - 15}Z" fill="${BUN}" ${O()}/><path d="M${cx - 30} ${by - 5}H${cx + 26}" stroke="#c98a3e" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M${cx - 48} ${by - 22}Q${cx - 30} ${by - 28} ${cx - 12} ${by - 24}Q${cx + 8} ${by - 28} ${cx + 28} ${by - 24}Q${cx + 44} ${by - 28} ${cx + 48} ${by - 22}L${cx + 48} ${by - 14}${ruff}Z" fill="#7fb23f" ${O(2.8)}/><path d="M${cx - 34} ${by - 21}l8 4M${cx - 4} ${by - 21}l8 4M${cx + 24} ${by - 21}l8 4" stroke="#5e8c27" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M${cx - 41} ${by - 31}H${cx + 41}Q${cx + 45} ${by - 27} ${cx + 41} ${by - 23}H${cx - 41}Q${cx - 45} ${by - 27} ${cx - 41} ${by - 31}Z" fill="#d8402c" ${O(2.8)}/><path d="M${cx - 34} ${by - 27}H${cx + 30}" stroke="#f2876e" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M${cx - 45} ${by - 47}H${cx + 45}Q${cx + 50} ${by - 39} ${cx + 45} ${by - 31}H${cx - 45}Q${cx - 50} ${by - 39} ${cx - 45} ${by - 47}Z" fill="#6a361f" ${O()}/><path d="M${cx - 34} ${by - 37}l6-2 5 2M${cx - 12} ${by - 35}l6-2 5 2M${cx + 10} ${by - 38}l6-2 5 2M${cx + 28} ${by - 35}l5-2 4 2" stroke="#4a2414" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M${cx - 50} ${by - 50}H${cx + 50}L${cx + 52} ${by - 42}Q${cx + 49} ${by - 37} ${cx + 46} ${by - 42}L${cx + 45} ${by - 45}H${cx + 30}V${by - 40}Q${cx + 26} ${by - 33} ${cx + 22} ${by - 40}V${by - 45}H${cx + 2}V${by - 36}Q${cx - 3} ${by - 29} ${cx - 8} ${by - 36}V${by - 45}H${cx - 28}V${by - 42}Q${cx - 32} ${by - 37} ${cx - 36} ${by - 42}V${by - 45}H${cx - 45}L${cx - 46} ${by - 42}Q${cx - 49} ${by - 37} ${cx - 52} ${by - 42}Z" fill="${CHEESE}" ${O(2.6)}/>` +
    crown(cx, by - 49, 46, 40, null);
}
/* fries standing up in a fan from one corner of the box (their feet are hidden by the front wall) */
function friesFan(x: number, by: number): string {
  const F: Array<[number, number, number]> = [[-12, 44, -27], [-7, 50, -18], [-2, 53, -9], [3, 54, 0], [8, 52, 9], [12, 48, 19], [15, 42, 28], [-9, 40, -4], [1, 44, 14], [10, 40, -14]];
  return F.map(([dx, len, a]) => {
    const bx = x + dx;
    return `<g transform="rotate(${a} ${bx} ${by})"><rect x="${bx - 4.5}" y="${by - len}" width="9" height="${len}" rx="2.6" fill="#f2c24f" ${O(2.4)}/><path d="M${bx - 1} ${by - len + 5}v${len - 12}" stroke="#ffe08a" stroke-width="2" stroke-linecap="round"/><path d="M${bx - 4.5} ${by - len + 4}h9" stroke="#d99a2b" stroke-width="2.4"/></g>`;
  }).join('');
}
/* what goes inside a clamshell. ys = the rim of the base. The food sits DOWN in the base and is never taller than the shut lid. */
function burgerPlate(cx: number, ys: number, w: number, d: number, anim: boolean): string {
  const bx = cx - w * 0.18, fx = cx + 47, base = ys - 2;
  return dropIn(anim, d + 0.16, friesFan(fx, ys + 8)) +
    dropIn(anim, d + 0.3, `<path d="M${fx - 25} ${base + 2}C${fx - 17} ${base - 11} ${fx + 6} ${base - 17} ${fx + 25} ${base - 14}C${fx + 27} ${base - 6} ${fx + 6} ${base + 5} ${fx - 25} ${base + 2}Z" fill="#5e7d22" ${O(2.6)}/>
      <path d="M${fx - 14} ${base - 3}C${fx - 6} ${base - 9} ${fx + 6} ${base - 12} ${fx + 16} ${base - 11}" stroke="#a9c25a" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <path d="M${fx - 8} ${base}h.1M${fx + 2} ${base - 3}h.1M${fx + 12} ${base - 6}h.1" stroke="#3f5a14" stroke-width="3" stroke-linecap="round"/>`) +
    dropIn(anim, d, sc(bx, ys + 12, 0.9, burgerStack(bx, ys + 12)));
}
function pancakeStack(cx: number, ys: number, w: number, d: number, anim: boolean): string {
  const px = cx - w * 0.13, sx = cx + w * 0.31, base = ys + 6;
  const cake = (y: number) => `<path d="M${px - 54} ${y - 9}V${y}A54 12 0 0 0 ${px + 54} ${y}V${y - 9}Z" fill="#b8742c" ${O(2.8)}/><ellipse cx="${px}" cy="${y - 9}" rx="54" ry="12" fill="#e9b765" ${O(2.8)}/>`;
  const stack = cake(base) + cake(base - 11) + cake(base - 22) +
    `<path d="M${px - 30} ${base - 33}q14 4 30 0M${px + 6} ${base - 29}q12 3 22 -1" stroke="#c98c3e" stroke-width="2.2" fill="none" stroke-linecap="round"/>
     <path d="M${px - 12} ${base - 41}L${px + 10} ${base - 44}L${px + 18} ${base - 35}L${px - 4} ${base - 32}Z" fill="#f7e08a" ${O(2.4)}/><path d="M${px - 6} ${base - 39}l12-2" stroke="#fff6c8" stroke-width="2" stroke-linecap="round"/>`;
  const cup = `<path d="M${sx - 17} ${base - 22}L${sx - 13} ${base}H${sx + 13}L${sx + 17} ${base - 22}Z" fill="#fbfaf6" ${O(2.4)}/>
    <path d="M${sx - 15} ${base - 14}L${sx - 13} ${base - 2}H${sx + 13}L${sx + 15} ${base - 14}Z" fill="#7a3d12" opacity=".85"/>
    <ellipse cx="${sx}" cy="${base - 23}" rx="19" ry="5" fill="#eef4f6" fill-opacity=".75" ${O(2.2)}/>`;
  return dropIn(anim, d, stack) + dropIn(anim, d + 0.24, cup);
}

/* Dentro del envase: huevos con bacon, omelette con tostada, sándwich en mitades. */
function eggsPlate(cx: number, ys: number, w: number, d: number, anim: boolean): string {
  // flat food: it sits high in the base so it shows over the front wall
  const ex = cx - w * 0.17;
  return dropIn(anim, d, sc(ex, ys - 4, 0.9, friedEgg(ex, ys - 4))) +
    dropIn(anim, d + 0.14, sc(ex + 42, ys - 10, 0.8, friedEgg(ex + 42, ys - 10))) +
    dropIn(anim, d + 0.28, sc(cx + w * 0.28, ys - 2, 0.6, baconStrips(cx + w * 0.28, ys - 2)));
}
function steakPiece(cx: number, by: number): string {
  return `<path d="M${cx - 50} ${by - 1}C${cx - 56} ${by - 15} ${cx - 30} ${by - 24} ${cx + 2} ${by - 22}C${cx + 34} ${by - 24} ${cx + 56} ${by - 15} ${cx + 50} ${by - 2}C${cx + 42} ${by + 6} ${cx - 40} ${by + 6} ${cx - 50} ${by - 1}Z" fill="#7a3b22" ${O()}/>
    <path d="M${cx - 46} ${by - 5}C${cx - 28} ${by + 2} ${cx + 26} ${by + 2} ${cx + 46} ${by - 6}" stroke="#e8c9a2" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M${cx - 32} ${by - 18}l13 13M${cx - 8} ${by - 21}l13 15M${cx + 16} ${by - 21}l13 15" stroke="#3a1a0e" stroke-width="4" stroke-linecap="round"/>`;
}
function steakPlate(cx: number, ys: number, w: number, d: number, anim: boolean): string {
  const sx = cx - w * 0.14;
  return dropIn(anim, d, sc(sx, ys + 2, 0.85, steakPiece(sx, ys + 2))) + dropIn(anim, d + 0.18, friesFan(cx + 50, ys + 8));
}
function saladMound(cx: number, ys: number, w: number, d: number, anim: boolean): string {
  const x = cx - w * 0.04, b = ys + 6;
  const leaves = `<path d="M${x - 66} ${b}C${x - 70} ${b - 22} ${x - 46} ${b - 34} ${x - 26} ${b - 28}C${x - 14} ${b - 44} ${x + 18} ${b - 44} ${x + 28} ${b - 30}C${x + 48} ${b - 36} ${x + 72} ${b - 20} ${x + 66} ${b}Z" fill="#7cb342" ${O()}/>
    <path d="M${x - 44} ${b - 18}q10 -8 20 -2M${x + 4} ${b - 28}q10 -6 18 0M${x + 34} ${b - 16}q10 -6 18 2" stroke="#b5dc7a" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
  const tops = `<ellipse cx="${x - 22}" cy="${b - 22}" rx="11" ry="5" fill="#e2453a" ${O(2.2)}/><ellipse cx="${x - 22}" cy="${b - 22}" rx="6" ry="2.4" fill="#f6a199"/>
    <rect x="${x + 10}" y="${b - 30}" width="13" height="11" rx="2" fill="#e2a95a" ${O(2.2)}/><ellipse cx="${x + 40}" cy="${b - 20}" rx="10" ry="4.6" fill="#e2453a" ${O(2.2)}/>`;
  return dropIn(anim, d, leaves) + dropIn(anim, d + 0.2, tops);
}
function toastHalf(x: number, by: number): string {
  return `<path d="M${x - 22} ${by}L${x + 22} ${by}L${x + 4} ${by - 38}Q${x} ${by - 44} ${x - 6} ${by - 38}Z" fill="#e2a95a" ${O(2.6)}/>
    <path d="M${x - 14} ${by - 5}L${x + 14} ${by - 5}L${x + 2} ${by - 30}Z" fill="#f4d79a"/>`;
}
function omelettePlate(cx: number, ys: number, w: number, d: number, anim: boolean): string {
  const ox = cx - w * 0.12;
  return dropIn(anim, d, sc(ox, ys, 0.95, omelette(ox, ys))) + dropIn(anim, d + 0.22, toastHalf(cx + w * 0.3, ys + 8));
}
function sandwichHalf(x: number, by: number): string {
  // triangle half, cut face to us: crust, lettuce, meat, cheese, bread up to the point
  const H = 50, W = 30;
  const band = (h0: number, h1: number, fill: string) => {
    const a = W * (1 - h0 / H), b = W * (1 - h1 / H);
    return `<path d="M${f1(x - a)} ${by - h0}L${f1(x + a)} ${by - h0}L${f1(x + b)} ${by - h1}L${f1(x - b)} ${by - h1}Z" fill="${fill}"/>`;
  };
  return `<path d="M${x - W} ${by}L${x + W} ${by}L${x} ${by - H}Z" fill="#f1dcae"/>` +
    band(0, 7, '#d9a85c') + band(7, 13, '#6aa32e') + band(13, 19, '#e48a8a') + band(19, 23, CHEESE) +
    `<path d="M${x - W} ${by}L${x + W} ${by}L${x} ${by - H}Z" fill="none" ${O(2.8)}/>
    <path d="M${x} ${by - H + 4}V${by - H - 12}" stroke="#c9a46a" stroke-width="2.6" stroke-linecap="round"/><path d="M${x - 4} ${by - H - 12}q4 -7 8 0q-4 -3 -8 0Z" fill="${RED}" ${O(1.6)}/>`;
}
function sandwichHalves(cx: number, ys: number, w: number, d: number, anim: boolean): string {
  return dropIn(anim, d, sandwichHalf(cx - w * 0.17, ys + 10)) + dropIn(anim, d + 0.16, sandwichHalf(cx + w * 0.12, ys + 10)) +
    dropIn(anim, d + 0.3, sc(cx + w * 0.34, ys + 10, 0.8, `<path d="M${cx + w * 0.34 - 14} ${ys + 10}V${ys - 6}h28V${ys + 10}Z" fill="#5e7d22" ${O(2.4)}/>`));
}
function thankYou(px: number, py: number, k: number, deform: boolean): string {
  const W = 94;
  let s = '';
  for (let i = 0; i < 5; i++) {
    const solid = i === 2, w = deform ? W * (0.9 + 0.026 * i) : W, x = px + (deform ? (i - 2) * 0.9 : 0);
    s += fitText(x, py - 52 + i * 19, w, 'THANK YOU', `class="cd" font-size="18.5" ` +
      (solid ? `fill="${TY_RED}" stroke="${TY_RED}" stroke-width=".8" stroke-linejoin="round"` : `fill="none" stroke="${TY_RED}" stroke-width="1.25" stroke-linejoin="round"`));
  }
  s += fitText(px, py + 40, 82, 'Have A Nice Day!', `class="cd" font-size="12.5" fill="${TY_RED}"`);
  s += `<path d="M${px - 36} ${py + 50}H${px + 36}M${px - 27} ${py + 55}H${px + 27}" stroke="#a6adb5" stroke-width="1.4" stroke-linecap="round"/>`;
  return k === 1 ? s : sc(px, py, k, s);
}

/** Builds the SVG (defs + the one scene) for the current state. */
export function drawScene(inp: DrawInput): string {
  const { plan, en } = inp;
  const pk: TrackerPackaging = { ...inp.pk };
  if (pk.print === 'logo' && !inp.logoUrl) pk.print = 'name';   // no logo uploaded → print the name
  const isPlastic = pk.bag === 'plastic-white';
  const paper = PAPERS[pk.bag === 'paper-white' ? 'paper-white' : 'kraft'];
  const B = BOXES[pk.containers] ?? BOXES.kraft;
  let UID = 0;
  const uid = (p: string) => `ks-${p}${++UID}`;
  const NAME = inp.label, NUM = `#${inp.num}`;

  /* ── containers ── */
  interface PackOpts { d?: number; h?: number; rot?: number; stx?: number }
  function clam(u: PackUnit, cx: number, by: number, mode: 'anim' | 'closed' | 'static', o: PackOpts = {}): string {
    const w = 180, H = 48, D = 44, i = 14, LF = 36;
    const L = cx - w / 2, Rx = cx + w / 2, ys = by - H, yb = ys - D, yt = ys - LF, ytb = yb - LF;
    const anim = mode === 'anim';
    const inside = `<path d="M${L} ${ys}L${L + i} ${yb}H${Rx - i}L${Rx} ${ys}Z" fill="${B.inner}" ${O(2.6)}/>
      <path d="M${L + 11} ${ys - 2}L${L + i + 9} ${yb + 13}H${Rx - i - 9}L${Rx - 11} ${ys - 2}Z" fill="${B.floor}"/>`;
    const front = `<path d="M${L} ${ys}H${Rx}L${Rx - 5} ${by}H${L + 5}Z" fill="${B.front}" ${O()}/>
      <path d="M${L + 10} ${ys + 8}H${Rx - 36}" stroke="${B.hi}" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M${Rx - 16} ${ys + 4}L${Rx - 19} ${by - 4}" stroke="#000" stroke-opacity="${B.shade}" stroke-width="12"/>` +
      (B.foam ? `<path d="M${L + 8} ${by - 10}H${Rx - 8}" stroke="#d9d5cb" stroke-width="2" stroke-linecap="round"/>` : '');
    const lid = (out: boolean) => {
      const top = out ? B.top : B.lidIn, fr = out ? (B.lidF ?? B.front) : B.lidInF;
      const op = B.clear ? ` fill-opacity="${out ? 0.5 : 0.6}"` : '';
      let s = `<rect x="${L}" y="${yb - D - 14}" width="${w}" height="${2 * D + 28}" fill="#000" opacity="0"/>
        <path d="M${L + 2} ${yt}L${L + i} ${ytb}H${Rx - i}L${Rx - 2} ${yt}Z" fill="${top}"${op} ${O()}/>
        <path d="M${L - 2} ${yt}H${Rx + 2}V${ys + 3}H${L - 2}Z" fill="${fr}"${op} ${O()}/>`;
      if (out) {
        s += `<path d="M${L + i + 12} ${ytb + 8}H${Rx - i - 44}" stroke="${B.clear ? '#fff' : B.hi}" stroke-width="3" stroke-linecap="round"/>
          <path d="M${Rx - 14} ${yt + 3}V${ys}" stroke="#000" stroke-opacity="${B.shade}" stroke-width="12"/>
          <path d="M${L + 18} ${yt - 6}L${L + i + 10} ${ytb + 6}H${Rx - i - 10}L${Rx - 18} ${yt - 6}Z" fill="none" stroke="${B.foam ? '#dcd8ce' : B.clear ? '#9fb0b7' : '#c4925a'}" stroke-width="2"/>`;
        s += B.foam ? `<rect x="${cx - 22}" y="${ys}" width="16" height="9" rx="3" fill="${B.front}" ${O(2.2)}/><rect x="${cx + 6}" y="${ys}" width="16" height="9" rx="3" fill="${B.front}" ${O(2.2)}/>`
          : `<rect x="${cx - 12}" y="${ys}" width="24" height="9" rx="3" fill="${B.front}" ${O(2.2)}/>`;
      } else {
        s += `<path d="M${L + 14} ${yt - 3}L${L + i + 8} ${ytb + 5}H${Rx - i - 8}L${Rx - 14} ${yt - 3}Z" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="3"/>`;
      }
      return s;
    };
    const sx = cx + (o.stx ?? 0);
    const sticker = `<g transform="rotate(${o.rot ?? -4} ${sx} ${ys})"><rect x="${sx - 34}" y="${ys - 22}" width="68" height="44" rx="3" fill="${PAPER}" ${O(2.4)}/>
      <rect x="${sx - 32.8}" y="${ys - 20.8}" width="65.6" height="7" fill="${RED}"/>
      ${NAME ? mk(sx, ys + 5, NAME, 19, 60) + mk(sx, ys + 18.5, NUM, 12, 56) : mk(sx, ys + 11, NUM, 19, 60)}</g>`;
    const fill = (an: boolean, d: number) => {
      switch (u.fill) {
        case 'burgerPlate': return burgerPlate(cx, ys, w, d, an);
        case 'pancakeStack': return pancakeStack(cx, ys, w, d, an);
        case 'eggsPlate': return eggsPlate(cx, ys, w, d, an);
        case 'omelettePlate': return omelettePlate(cx, ys, w, d, an);
        case 'sandwichHalves': return sandwichHalves(cx, ys, w, d, an);
        case 'steakPlate': return steakPlate(cx, ys, w, d, an);
        case 'saladMound': return saladMound(cx, ys, w, d, an);
        default: return '';
      }
    };
    // shut: opaque lid = nothing inside to draw; clear lid = the food shows through it
    if (!anim) return B.clear ? inside + fill(false, 0) + front + lid(true) + sticker : front + lid(true) + sticker;
    const d = o.d ?? 0;
    return `<g class="pl a" style="--d:${d};--h:${o.h ?? 2}"><g class="lidB a">${lid(false)}</g>${inside}${fill(true, d + 0.3)}${front}<g class="lidF a">${lid(true)}</g><g class="stk a">${sticker}</g></g>`;
  }
  /* round deli container (quart), clear plastic with a flat clear lid. Soup is poured in (.fillR), the lid drops on. */
  function quart(cx: number, by: number, mode: 'anim' | 'closed' | 'static', o: PackOpts = {}): string {
    const tw = 54, bw = 44, h = 92, top = by - h, anim = mode === 'anim', id = uid('qt');
    const body = `M${cx - tw} ${top}L${cx - bw} ${by - 5}Q${cx} ${by + 4} ${cx + bw} ${by - 5}L${cx + tw} ${top}Z`;
    const lv = top + 14;
    let s = `<clipPath id="${id}"><path d="${body}"/></clipPath><path d="${body}" fill="#eef4f6" fill-opacity=".55"/>`;
    s += `<g clip-path="url(#${id})"><g class="${anim ? 'fillR a' : ''}" style="--fh:${h}px;--fd:${f1((o.d ?? 0) + 0.5)}">
      <rect x="${cx - 60}" y="${lv}" width="120" height="${h}" fill="#e3a640"/>
      <path d="M${cx - 40} ${lv + 26}q8-7 16 0t16 0t16 0t16 0M${cx - 34} ${lv + 50}q8-7 16 0t16 0t16 0" stroke="#f8e2a2" stroke-width="5" fill="none" stroke-linecap="round"/>
      <circle cx="${cx - 26}" cy="${lv + 38}" r="5.5" fill="#e4702a" ${O(1.8)}/><circle cx="${cx + 20}" cy="${lv + 62}" r="5.5" fill="#e4702a" ${O(1.8)}/><circle cx="${cx + 8}" cy="${lv + 34}" r="4.5" fill="#8fb547" ${O(1.8)}/>
      <path d="M${cx - 12} ${lv + 60}l9-5 8 4-3 8-10 1Z" fill="#f4e7cd" ${O(1.8)}/><path d="M${cx + 24} ${lv + 40}l8-3 6 6-6 6-8-2Z" fill="#f4e7cd" ${O(1.8)}/>
      <ellipse cx="${cx}" cy="${lv}" rx="${tw - 3}" ry="8.5" fill="#efbc55"/>
      <path d="M${cx - 30} ${lv - 1}q7-4 14 0t14 0M${cx + 6} ${lv + 2}q7-4 14 0" stroke="#f8e2a2" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <circle cx="${cx + 26}" cy="${lv - 2}" r="3.4" fill="#e4702a"/><circle cx="${cx - 18}" cy="${lv + 3}" r="3" fill="#8fb547"/></g></g>`;
    s += `<path d="${body}" fill="none" ${O(2.8)}/><path d="M${cx - tw + 9} ${top + 10}L${cx - bw + 6} ${by - 16}" stroke="#fff" stroke-width="4.5" stroke-linecap="round" opacity=".8"/>
      <ellipse cx="${cx}" cy="${top}" rx="${tw}" ry="9" fill="none" ${O(2.6)}/>`;
    const lid = `<path d="M${cx - tw - 3} ${top - 3}V${top + 3}A${tw + 3} 10 0 0 0 ${cx + tw + 3} ${top + 3}V${top - 3}Z" fill="#e6eef1" fill-opacity=".8" ${O(2.4)}/>
      <ellipse cx="${cx}" cy="${top - 3}" rx="${tw + 3}" ry="10" fill="#f1f6f8" fill-opacity=".72" ${O(2.4)}/>
      <ellipse cx="${cx}" cy="${top - 3}" rx="${tw - 9}" ry="6" fill="none" stroke="#97aab2" stroke-width="2"/>
      <path d="M${cx - 34} ${top - 8}q16-6 34-5" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    s += anim ? `<g class="dl a" style="--d:${f1((o.h ?? 2) - 0.3)}">${lid}</g>` : lid;
    const sticker = `<g transform="rotate(-3 ${cx} ${by - 40})"><rect x="${cx - 29}" y="${by - 58}" width="58" height="38" rx="3" fill="${PAPER}" ${O(2.4)}/>
      <rect x="${cx - 27.8}" y="${by - 56.8}" width="55.6" height="6" fill="${RED}"/>
      ${NAME ? mk(cx, by - 35, NAME, 16, 50) + mk(cx, by - 24, NUM, 10, 46) : mk(cx, by - 29, NUM, 16, 50)}</g>`;
    s += anim ? `<g class="stk a">${sticker}</g>` : sticker;
    return anim ? `<g class="pl a" style="--d:${o.d ?? 0};--h:${o.h ?? 2}">${s}</g>` : s;
  }
  /* clear to-go cup: shake visible through the wall, whipped cream + cherry under a clear dome lid, red straw */
  function shakeCup(cx: number, by: number, mode: 'anim' | 'closed' | 'static'): string {
    const tw = 33, bw = 23, h = 122, top = by - h, anim = mode === 'anim', clipId = uid('sk');
    const A = (cls: string, d: number, inner: string) => (anim ? `<g class="${cls} a" style="--d:${d}">${inner}</g>` : inner);
    const body = `M${cx - tw} ${top}L${cx - bw} ${by}H${cx + bw}L${cx + tw} ${top}Z`;
    let s = `<clipPath id="${clipId}"><path d="${body}"/></clipPath><path d="${body}" fill="#eef4f3" fill-opacity=".7"/>`;
    s += `<g clip-path="url(#${clipId})"><g class="${anim ? 'fillR a' : ''}" style="--fh:${h}px"><rect x="${cx - 40}" y="${top + 7}" width="80" height="${h}" fill="#6b3820"/>
      <path d="M${cx - 36} ${top + 38}q12 7 24 0t24 0t24 0M${cx - 36} ${top + 76}q12 7 24 0t24 0t24 0" stroke="#86502f" stroke-width="3" fill="none"/></g></g>`;
    s += `<path d="${body}" fill="none" ${O(2.8)}/><path d="M${cx - 23} ${top + 12}L${cx - 16} ${by - 14}" stroke="#fff" stroke-width="4.2" stroke-linecap="round" opacity=".85"/>`;
    s += A('dl', 1.6, `<path d="M${cx - tw + 3} ${top + 2}C${cx - tw - 3} ${top - 10} ${cx - 18} ${top - 18} ${cx - 9} ${top - 13}C${cx - 7} ${top - 25} ${cx + 11} ${top - 25} ${cx + 11} ${top - 13}C${cx + 21} ${top - 18} ${cx + tw + 3} ${top - 9} ${cx + tw - 3} ${top + 2}Z" fill="${PAPER}" ${O(2.6)}/>
      <path d="M${cx - 19} ${top - 5}q8 4 16 0M${cx + 2} ${top - 7}q8 4 16 0" stroke="#d9cfbd" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <circle cx="${cx + 1}" cy="${top - 25}" r="6.5" fill="${RED}" ${O(2.4)}/><path d="M${cx - 1.5} ${top - 28}q2-2.5 4.5-2.5" stroke="#ff8a95" stroke-width="2" fill="none" stroke-linecap="round"/>`);
    s += A('dl', 1.95, `<rect x="${cx - tw - 4}" y="${top - 6}" width="${2 * tw + 8}" height="9" rx="2.5" fill="#e3ebec" ${O(2.4)}/>
      <path d="M${cx - tw + 1} ${top - 6}C${cx - tw + 1} ${top - 52} ${cx + tw - 1} ${top - 52} ${cx + tw - 1} ${top - 6}" fill="#eef6f7" fill-opacity=".3" ${O(2.6)}/>
      <path d="M${cx - 24} ${top - 16}C${cx - 22} ${top - 30} ${cx - 12} ${top - 38} ${cx - 1} ${top - 39}" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round" opacity=".95"/>`);
    s += A('dl', 2.3, `<path d="M${cx + 9} ${top - 38}L${cx + 22} ${top - 98}" stroke="${INK}" stroke-width="11.5" stroke-linecap="round"/>
      <path d="M${cx + 9} ${top - 38}L${cx + 22} ${top - 98}" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>
      <path d="M${cx + 12} ${top - 52}L${cx + 19} ${top - 86}" stroke="#ff8a95" stroke-width="1.8" stroke-linecap="round"/>`);
    return s;
  }
  /* hot paper cup: white cup, kraft sleeve, flat lid with a sip slot */
  function hotCup(cx: number, by: number, mode: 'anim' | 'closed' | 'static'): string {
    const tw = 31, bw = 23, h = 96, top = by - h, anim = mode === 'anim';
    const A = (d: number, inner: string) => (anim ? `<g class="dl a" style="--d:${d}">${inner}</g>` : inner);
    const xa = (y: number) => tw - (tw - bw) * (y - top) / h;
    const y1 = top + 26, y2 = top + 64;
    let s = `<path d="M${cx - tw} ${top}L${cx - bw} ${by}H${cx + bw}L${cx + tw} ${top}Z" fill="#fbfaf6" ${O()}/>
      <path d="M${cx + tw - 9} ${top + 4}L${cx + bw - 7} ${by - 4}" stroke="#000" stroke-opacity=".07" stroke-width="10"/>
      <path d="M${cx - tw + 8} ${top + 8}L${cx - bw + 6} ${by - 10}" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>`;
    s += A(1.0, `<path d="M${f1(cx - xa(y1) - 2)} ${y1}L${f1(cx - xa(y2) - 2)} ${y2}H${f1(cx + xa(y2) + 2)}L${f1(cx + xa(y1) + 2)} ${y1}Z" fill="${KR}" ${O(2.6)}/>
      <path d="M${cx - 18} ${y1 + 4}V${y2 - 4}M${cx - 8} ${y1 + 4}V${y2 - 4}M${cx + 2} ${y1 + 4}V${y2 - 4}M${cx + 12} ${y1 + 4}V${y2 - 4}" stroke="#a8733c" stroke-width="1.8"/>`);
    s += A(1.4, `<rect x="${cx - tw - 4}" y="${top - 9}" width="${2 * tw + 8}" height="12" rx="3.5" fill="#f1eee6" ${O(2.4)}/>
      <rect x="${cx - tw + 3}" y="${top - 16}" width="${2 * tw - 6}" height="8" rx="3.5" fill="#fbfaf6" ${O(2.2)}/>
      <rect x="${cx + 6}" y="${top - 14}" width="13" height="3.6" rx="1.8" fill="${INK}"/>`);
    return s;
  }
  const packOf = (u: PackUnit, cx: number, by: number, mode: 'anim' | 'closed' | 'static', o: PackOpts = {}): string => {
    switch (u.pack) {
      case 'clam': return clam(u, cx, by, mode, o);
      case 'quart': return quart(cx, by, mode, o);
      case 'shakeCup': return shakeCup(cx, by, mode);
      case 'hotCup': return hotCup(cx, by, mode);
    }
  };

  /* ── the bag ── */
  function bagPrint(px: number, py: number, r: number, deform: boolean): string {
    const ink = isPlastic ? INK : paper.ink;
    let s = '';
    if (pk.print === 'thank-you') {
      s = thankYou(px, py, r / 33, deform);
    } else if (pk.print === 'logo' && inp.logoUrl) {
      const id = uid('lg');
      s = `<clipPath id="${id}"><circle cx="${px}" cy="${py}" r="${r}"/></clipPath>
        <image href="${esc(inp.logoUrl)}" x="${f1(px - r * 1.04)}" y="${f1(py - r * 1.04)}" width="${f1(r * 2.08)}" height="${f1(r * 2.08)}" clip-path="url(#${id})" preserveAspectRatio="xMidYMid slice"/>
        <circle cx="${px}" cy="${py}" r="${r}" fill="none" stroke="${INK}" stroke-width="2"/>`;
    } else if (pk.print === 'name') {
      const words = bagLines(inp.restaurantName);
      if (words.length) {
        const n = Math.max(...words.map((w) => w.length));
        const fs = f1(Math.min(r * 0.78, (r * 2.3) / (n * 0.5))), lh = fs * 0.94, y0 = py - (words.length - 1) * lh / 2 + fs * 0.34;
        s = words.map((w, k) => fitText(px, y0 + k * lh, Math.min(r * 2.1, w.length * fs * 0.5), w, `class="cd" font-size="${fs}" fill="${ink}"`)).join('') +
          `<path d="M${f1(px - r * 0.5)} ${f1(y0 - fs - 5)}H${f1(px + r * 0.5)}M${f1(px - r * 0.5)} ${f1(y0 + (words.length - 1) * lh + 9)}H${f1(px + r * 0.5)}" stroke="${ink}" stroke-width="2.4"/>`;
      }
    } else if (pk.print === 'heart') {
      // only a red heart, never any text with it
      s = `<path d="M${px} ${f1(py + r * 0.78)}C${f1(px - r * 1.32)} ${f1(py - r * 0.08)} ${f1(px - r * 0.72)} ${f1(py - r * 1.06)} ${px} ${f1(py - r * 0.4)}C${f1(px + r * 0.72)} ${f1(py - r * 1.06)} ${f1(px + r * 1.32)} ${f1(py - r * 0.08)} ${px} ${f1(py + r * 0.78)}Z" fill="${RED}"/>`;
    }
    // printed on a bag that is tied or crumpled: the print follows the panel (a slight skew + squash)
    return deform && s ? `<g transform="translate(${px} ${py}) skewX(-3) scale(1 .95) translate(${-px} ${-py})">${s}</g>` : s;
  }
  /* the order ticket on the side of the bag: taped (plastic) or stapled (paper). Never over the print. */
  function bagTicket(tx: number, ty: number): string {
    const big = NAME || NUM, n = big.length;
    const fs = f1(Math.min(24, 46 / (n * 0.47))), bw = Math.min(46, n * fs * 0.47);
    const t = `<rect x="${tx - 26}" y="${ty - 30}" width="52" height="60" fill="${PAPER}" ${O(2.2)}/>
      ${fitText(tx, ty - 15, en ? 28 : 32, en ? 'TO GO' : 'LLEVAR', 'font-size="8" font-weight="700" fill="#6b665d"')}
      ${fitText(tx, ty + 9, bw, big, `class="cd" font-size="${fs}" fill="${INK}"`)}
      ${NAME ? `<text x="${tx}" y="${ty + 23}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${INK}">${esc(NUM)}</text>` : ''}`;
    const fix = isPlastic
      ? `<rect x="${tx - 15}" y="${ty - 36}" width="30" height="12" fill="#eef3f7" fill-opacity=".7" stroke="#9aa6b2" stroke-width="1.2" transform="rotate(-6 ${tx} ${ty - 30})"/>`
      : `<rect x="${tx - 9}" y="${ty - 26}" width="18" height="3.6" rx="1.4" fill="#8c8881"/>`;
    return `<g transform="rotate(${isPlastic ? 6 : 4} ${tx} ${ty})">${t}${fix}</g>`;
  }
  /* the bagged containers seen through the plastic: closed, stacked from the bottom, scaled to the bag */
  function bagContents(cx: number, by: number): string {
    let s = '', y = by - 6;
    plan.bagged.forEach((u) => {
      const k = Math.min(0.62, (BAGW * 0.8) / PACK_W[u.pack]), hgt = (u.pack === 'clam' ? 130 : 104) * k;
      s += sc(cx, y, k, packOf(u, cx, y, 'closed', { rot: 0 }));
      y -= hgt - 6;
    });
    return s;
  }
  /* where the print sits on the plastic bag: the THANK YOU block is centred a bit left (the ticket goes on the right) */
  const plPrint = (cx: number, by: number, h: number, deform: boolean) => (pk.print === 'thank-you' ? bagPrint(cx - 12, by - h * (deform ? 0.45 : 0.44), 33, deform) : bagPrint(cx - 12, by - h * (deform ? 0.45 : 0.48), 33, deform));
  /* white plastic T-shirt bag, open (handles up). back = inside panel, front = see-through front panel */
  function tshirtOpen(cx: number, by: number, part: 'back' | 'front'): string {
    const w = BAGW, h = BAGH_PL, L = cx - w / 2, R = cx + w / 2, top = by - h, hh = 56, sw = 30;
    const dy = part === 'back' ? -5 : 0, ht = top - hh + dy, mouth = part === 'back' ? top - 14 : top;
    const hole = (x0: number) => `M${x0 + 6} ${ht + 9}H${x0 + 15}A6 6 0 0 1 ${x0 + 15} ${ht + 21}H${x0 + 6}A6 6 0 0 1 ${x0 + 6} ${ht + 9}Z`;
    const d = `M${L + 7} ${by}Q${L - 1} ${by} ${L - 1} ${by - 10}L${L - 3} ${ht + 10}Q${L - 3} ${ht} ${L + 8} ${ht}H${L + sw}Q${L + sw + 4} ${ht} ${L + sw + 5} ${ht + 14}C${L + sw + 8} ${mouth - 6} ${cx - 24} ${mouth} ${cx} ${mouth}C${cx + 24} ${mouth} ${R - sw - 8} ${mouth - 6} ${R - sw - 5} ${ht + 14}Q${R - sw - 4} ${ht} ${R - sw} ${ht}H${R - 8}Q${R + 3} ${ht} ${R + 3} ${ht + 10}L${R + 1} ${by - 10}Q${R + 1} ${by} ${R - 7} ${by}Z` +
      hole(L + 3) + hole(R - sw - 3);
    if (part === 'back') return `<path d="${d}" fill="${PL.back}" fill-rule="evenodd" stroke="${PL.line}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M${L + sw + 8} ${top - 2}C${cx - 20} ${top + 10} ${cx + 20} ${top + 10} ${R - sw - 8} ${top - 2}" stroke="#c9d3dd" stroke-width="3" fill="none"/>`;
    return `<path d="${d}" fill="${PL.f}" fill-opacity="${PL.op}" fill-rule="evenodd" stroke="${PL.line}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M${R - 12} ${ht + 14}L${R - 13} ${by - 6}" stroke="${PL.shade}" stroke-width="13" stroke-opacity=".55" stroke-linecap="round"/>
      <path d="M${L + 9} ${top + 4}V${by - 8}M${R - 9} ${top + 4}V${by - 8}" stroke="${PL.fold}" stroke-width="1.8"/>
      <path d="M${L + 18} ${ht + 30}L${L + 17} ${by - 30}" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/>
      <path d="M${L + 16} ${by - 20}q${w * 0.3} -7 ${w * 0.62} 1M${L + 22} ${top + 30}l26 22" stroke="${PL.fold}" stroke-width="1.8" fill="none" stroke-linecap="round"/>` +
      plPrint(cx, by, h, false);
  }
  /* behind the print the boxes are seen much less (printed plastic is nearly opaque under the ink) */
  function printFrost(cx: number, by: number, h: number): string {
    if (pk.print === 'none') return '';
    const px = cx - 12, py = by - h * 0.45;
    const [hw, top, bot] = pk.print === 'thank-you' ? [62, 72, 62] : [44, 46, 46];
    return `<rect x="${f1(px - hw)}" y="${f1(py - top)}" width="${2 * hw}" height="${top + bot}" rx="14" fill="${PL.f}" opacity=".78"/>`;
  }
  /* white plastic T-shirt bag, handles tied in a knot on top. The boxes show through the plastic. */
  function tshirtTied(cx: number, by: number): string {
    const w = BAGW, h = BAGH_PL, L = cx - w / 2, R = cx + w / 2, ky = by - h - 26;
    const d = `M${L + 7} ${by}Q${L - 1} ${by} ${L - 1} ${by - 10}L${L - 3} ${by - h * 0.6}C${L - 4} ${by - h - 2} ${cx - 30} ${ky + 16} ${cx - 10} ${ky + 7}H${cx + 10}C${cx + 30} ${ky + 16} ${R + 4} ${by - h - 2} ${R + 3} ${by - h * 0.6}L${R + 1} ${by - 10}Q${R + 1} ${by} ${R - 7} ${by}Z`;
    const ear = (sgn: number, tx: number, ty: number) => {
      const p = `M${cx + sgn * 3} ${ky - 2}C${cx + sgn * 14} ${ky - 10} ${cx + sgn * (tx + 10)} ${ky - ty + 12} ${cx + sgn * tx} ${ky - ty}C${cx + sgn * (tx - 10)} ${ky - ty - 10} ${cx + sgn * 6} ${ky - 22} ${cx + sgn * 2} ${ky - 6}`;
      return `<path d="${p}" stroke="${PL.line}" stroke-width="9.5" fill="none" stroke-linecap="round"/><path d="${p}" stroke="${PL.f}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    };
    return `<path d="${d}" fill="${PL.back}"/>${bagContents(cx, by)}${printFrost(cx, by, h)}
      <path d="${d}" fill="${PL.f}" fill-opacity="${PL.op}" stroke="${PL.line}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M${R - 12} ${by - h * 0.62}L${R - 13} ${by - 6}" stroke="${PL.shade}" stroke-width="13" stroke-opacity=".55" stroke-linecap="round"/>
      <path d="M${L + 18} ${by - h * 0.66}L${L + 17} ${by - 30}" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/>
      <path d="M${cx - 8} ${ky + 10}Q${cx - 22} ${by - h + 8} ${cx - 40} ${by - h + 34}M${cx + 1} ${ky + 12}Q${cx + 2} ${by - h + 14} ${cx - 3} ${by - h + 30}M${cx + 8} ${ky + 10}Q${cx + 24} ${by - h + 8} ${cx + 44} ${by - h + 30}M${L + 16} ${by - 20}q${w * 0.3} -7 ${w * 0.62} 1" stroke="${PL.fold}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
      ${ear(-1, 30, 30)}${ear(1, 26, 34)}
      <ellipse cx="${cx}" cy="${ky}" rx="12" ry="9" fill="${PL.f}" stroke="${PL.line}" stroke-width="2.6"/>
      <path d="M${cx - 6} ${ky - 2}q6 5 12 0M${cx - 4} ${ky + 4}q4 2 8 0" stroke="${PL.fold}" stroke-width="1.8" fill="none" stroke-linecap="round"/>` +
      plPrint(cx, by, h, true);
  }
  /* paper bag (kraft or white), front view; right side gusset. Open = serrated top + dark inside; shut = top rolled twice */
  function paperBody(cx: number, by: number): string {
    const P = paper, w = BAGW, h = BAGH_PA, L = cx - w / 2, Rx = cx + w / 2, top = by - h;
    let zz = `M${L} ${top + 12}`;
    const n = 9, st = w / n;
    for (let i = 0; i < n; i++) zz += `L${f1(L + st * (i + 0.5))} ${top + 6}L${f1(L + st * (i + 1))} ${top + 12}`;
    const g = w * 0.17;
    return `<path d="${zz}L${Rx + 2} ${by}H${L - 2}Z" fill="${P.f}" ${O()}/>
      <path d="M${Rx - g} ${top + 12}L${Rx - g + 1} ${by - 1.6}H${Rx + 0.6}L${Rx - 0.6} ${top + 12}Z" fill="#000" opacity=".1"/>
      <path d="M${Rx - g / 2} ${top + 14}L${Rx - g / 2 + 1} ${by - 24}L${Rx - g + 1} ${by - 2}M${Rx - g / 2 + 1} ${by - 24}L${Rx} ${by - 2}" stroke="${P.d}" stroke-width="2.2" fill="none" stroke-linejoin="round"/>
      <path d="M${Rx - g} ${top + 12}V${by - 2}" stroke="${P.d}" stroke-width="2.2"/>
      <path d="M${L + 12} ${top + 24}L${L + 11} ${by - 22}" stroke="${P.hi}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M${L} ${by - 18}H${Rx - g}" stroke="${P.d}" stroke-width="2.4"/>` +
      bagPrint(cx - g / 2 - 2, by - h * 0.44, pk.print === 'thank-you' ? 26 : 33, false);
  }
  function paperOpenTop(cx: number, by: number): string {
    const P = paper, w = BAGW, L = cx - w / 2, Rx = cx + w / 2, top = by - BAGH_PA;
    let zz = `M${L + 6} ${top + 2}`;
    const n = 8, st = (w - 12) / n;
    for (let i = 0; i < n; i++) zz += `L${f1(L + 6 + st * (i + 0.5))} ${top - 4}L${f1(L + 6 + st * (i + 1))} ${top + 2}`;
    return `<path d="${zz}L${Rx} ${top + 16}H${L}Z" fill="${P.d}" ${O(2.6)}/><path d="M${L + 6} ${top + 4}H${Rx - 6}L${Rx} ${top + 16}H${L}Z" fill="${P.in}"/>`;
  }
  function paperFold(cx: number, by: number): string {
    const P = paper, w = BAGW, L = cx - w / 2, R2 = L + w, top = by - BAGH_PA;
    return `<path d="M${L + 1} ${top + 30}H${R2 - 1}" stroke="#000" stroke-opacity=".14" stroke-width="6"/>
      <path d="M${L - 4} ${top + 12}H${R2 + 4}L${R2 + 2} ${top + 28}H${L - 2}Z" fill="${P.f1}" ${O()}/>
      <path d="M${L - 2} ${top - 4}Q${L - 2} ${top - 8} ${L + 3} ${top - 8}H${R2 - 3}Q${R2 + 2} ${top - 8} ${R2 + 2} ${top - 4}V${top + 12}H${L - 2}Z" fill="${P.f2}" ${O()}/>
      <path d="M${L + 6} ${top - 2}H${R2 - 40}" stroke="${P.hi}" stroke-width="3" stroke-linecap="round"/>
      <path d="M${L - 4} ${top + 12}L${L + 6} ${top + 20}L${L - 2} ${top + 28}M${R2 + 4} ${top + 12}L${R2 - 6} ${top + 20}L${R2 + 2} ${top + 28}" stroke="${P.d}" stroke-width="2.2" fill="none" stroke-linejoin="round"/>`;
  }
  const ticketAt = (cx: number, by: number) => (isPlastic
    ? (pk.print === 'thank-you' ? bagTicket(cx + BAGW / 2 - 4, by - BAGH_PL * 0.62) : bagTicket(cx + BAGW / 2 - 14, by - BAGH_PL * 0.8))
    : bagTicket(cx + BAGW / 2 - 12, by - BAGH_PA + 30));
  const bagOpen = (cx: number, by: number) => (isPlastic ? tshirtOpen(cx, by, 'back') + tshirtOpen(cx, by, 'front') : paperOpenTop(cx, by) + paperBody(cx, by));
  const bagClosed = (cx: number, by: number) => (isPlastic ? tshirtTied(cx, by) : paperBody(cx, by) + paperFold(cx, by)) + ticketAt(cx, by);
  function bagUp(cx: number, by: number, flyers: string): string {
    if (isPlastic) return `<g class="ob">${tshirtOpen(cx, by, 'back')}</g>${flyers}<g class="ob">${tshirtOpen(cx, by, 'front')}</g>
      <g class="tie a">${tshirtTied(cx, by)}</g><g class="tkt a">${ticketAt(cx, by)}</g>`;
    return `<g class="ob">${paperOpenTop(cx, by)}</g>${flyers}${paperBody(cx, by)}<g class="fold a">${paperFold(cx, by)}</g><g class="tkt a">${ticketAt(cx, by)}</g>`;
  }
  const shadow = (cx: number, by: number, rx: number) => `<ellipse cx="${f1(cx)}" cy="${by + 1}" rx="${f1(rx)}" ry="7" fill="#000" opacity=".28"/>`;
  const passTop = () => `<rect x="-4" y="386" width="724" height="30" fill="#d6d2ca" ${O()}/><path d="M-4 391H720" stroke="#f4f2ee" stroke-width="3"/>`;
  const hotWisps = (list: Wisp[]) => list.map(([x, y, d, o]) => `<path class="a" style="--d:${d};--o:${o}" d="M${f1(x)} ${y}c-9-12 9-21 0-33c-9-12 9-21 0-33" stroke="#f4eee2" stroke-width="4.5" fill="none" stroke-linecap="round"/>`).join('');

  /* ── layout from the order: drinks | bagged containers | bag in one row on the pass, then drinks + bag "up".
     K = how much the whole row is zoomed so the food reads on a phone (max 1.3, never wider than the scene). ── */
  interface Placed extends PackUnit { w: number; x: number; ux: number }
  const row: Placed[] = [...plan.drinks, ...plan.bagged].map((u) => ({ ...u, w: PACK_W[u.pack], x: 0, ux: 0 }));
  const drinksP = row.slice(0, plan.drinks.length), baggedP = row.slice(plan.drinks.length);
  const bagP = { w: BAGW, x: 0, ux: 0 };
  const gap = 16;
  const total = row.reduce((a, u) => a + u.w, 0) + BAGW + gap * row.length;
  let rx = 358 - total / 2;
  for (const u of row) { u.x = rx + u.w / 2; rx += u.w + gap; }
  bagP.x = rx + BAGW / 2;
  const up = [...drinksP.map((u) => u.w), BAGW + 30], tu = up.reduce((a, b) => a + b, 0) + 22 * (up.length - 1);
  let ux = 358 - tu / 2;
  drinksP.forEach((u) => { u.ux = ux + u.w / 2; ux += u.w + 22; });
  bagP.ux = ux + BAGW / 2;
  const K = f1(Math.min(1.3, 696 / total) * 100) / 100;
  const boxesMore = morePill(plan.moreUnits, en);

  /* ALMOST READY: containers open on the pass, food drops in, lids swing shut one by one, sticker; drinks get their lids; the empty bag waits open. */
  function packSVG(): string {
    let s = '';
    const hot: Wisp[] = [];
    drinksP.forEach((u, j) => { s += shadow(u.x, 404, u.w * 0.45) + `<g class="pl a" style="--d:${f1(0.05 + j * 0.08)}">${packOf(u, u.x, 404, 'anim')}</g>`; });
    baggedP.forEach((u, j) => {
      const d = f1(0.1 + 0.08 * j), h = f1(2.1 + 0.6 * j);
      s += shadow(u.x, 404, u.w * 0.44) + packOf(u, u.x, 404, 'anim', { d, h, rot: j % 2 ? 3 : -5, stx: j % 2 ? 6 : 0 });
      hot.push([u.x - u.w * 0.18, 300, f1(0.9 + j * 0.4), 0.7], [u.x + u.w * 0.2, 306, f1(1.15 + j * 0.4), 0.6]);
    });
    drinksP.forEach((u, j) => { if (u.pack === 'hotCup') hot.push([u.x, 288, f1(1.7 + j * 0.3), 0.8]); });
    s += shadow(bagP.x, 404, BAGW * 0.5) + `<g class="pl a" style="--d:.34">${bagOpen(bagP.x, 404)}</g>`;
    return passTop() + sc(358, 404, K, s + `<g class="bst">${hotWisps(hot)}</g>`) + boxesMore;
  }
  /* ORDER UP: containers fly into the bag, bag closes, ticket goes on, then bag + drinks slide together
     (under the heat lamp for pickup / onto the front counter for delivery). */
  function upSVG(): string {
    const fx = bagP.x - bagP.ux, n = baggedP.length, lift = isPlastic ? 176 : 140;
    let s = drinksP.map((u) => shadow(u.ux, 404, u.w * 0.45)).join('') + shadow(bagP.ux, 404, BAGW * 0.5);
    drinksP.forEach((u) => { s += `<g class="sld a" style="--fx:${f1(u.x - u.ux)}px">${packOf(u, u.ux, 404, 'static')}</g>`; });
    const flyers = baggedP.map((u, j) => {
      const ax = u.x - fx, fs = f1(Math.min(0.8, BAGW * 0.86 / u.w) * 100) / 100;
      return `<g class="fb a" style="--d:${f1(0.15 + j * (n > 2 ? 0.28 : 0.35))};--dx:${f1(bagP.ux - ax)}px;--fs:${fs};--fm:${f1((1 + fs) / 2 * 100) / 100};--fl:${lift}px">${packOf(u, ax, 404, 'closed', { rot: j % 2 ? 3 : -5, stx: j % 2 ? 6 : 0 })}</g>`;
    }).join('');
    s += `<g class="sld a" style="--fx:${f1(fx)}px">${bagUp(bagP.ux, 404, flyers)}</g>`;
    const base = inp.delivery
      ? `<rect x="-4" y="352" width="724" height="64" fill="#ece6db" ${O()}/>
      <path d="M-4 360H720" stroke="#fbf8f2" stroke-width="3"/>
      <path d="M40 374h.1M120 396h.1M210 368h.1M330 400h.1M520 372h.1M610 398h.1M680 366h.1M90 404h.1M460 404h.1" stroke="#c9c1b3" stroke-width="4" stroke-linecap="round"/>
      <rect x="-4" y="406" width="724" height="12" fill="${RED}" ${O(2.6)}/>
      <rect x="62" y="384" width="56" height="14" rx="3" fill="#c9c4bb" ${O(2.4)}/><path d="M90 384V352" stroke="${INK}" stroke-width="5"/>
      <g transform="rotate(-2 90 300)"><rect x="18" y="262" width="144" height="92" rx="4" fill="${PAPER}" ${O()}/>
        <rect x="18" y="262" width="144" height="24" rx="4" fill="${INK}"/>
        ${fitText(90, 279.5, en ? 66 : 112, en ? 'DRIVERS' : 'REPARTIDORES', `font-size="12" font-weight="700" fill="${PAPER}"`)}
        ${fitText(90, 318, 118, 'DELIVERY', `class="cd" font-size="30" fill="${RED}"`)}
        ${fitText(90, 341, 116, en ? 'PICK-UP HERE' : 'RECOGEN AQUÍ', `class="cd" font-size="19" fill="${INK}"`)}</g>`
      : passTop();
    return base + sc(358, 404, K, s) + boxesMore;
  }
  /* PICKED UP (pickup): bag + drinks are lifted off the pass; the torn stub ends on the ticket spike, stamped PICKED UP. */
  function homeSVG(): string {
    const items = drinksP.map((u, j) => `<g class="lift a" style="--d:${f1(0.15 + j * 0.1)}">${packOf(u, u.ux, 404, 'static')}</g>`).join('') +
      `<g class="lift a" style="--d:.38">${bagClosed(bagP.ux, 404)}</g>`;
    const kLbl = en ? 'PICKUP NUMBER' : 'TU NÚMERO';
    const num = inp.num || '—';
    const nw = Math.min(150, num.length * 32.7), nx = 348 - nw / 2;
    const nm = NAME, nn = nm.length;
    const nmFs = nn <= 4 ? 52 : Math.max(26, f1(52 * 4 / nn)), nmW = Math.min(128, nn * nmFs * 0.51);
    const stampTxt = en ? 'PICKED UP' : 'RECOGIDO';
    const time = inp.pickedTime;
    const stamp = time
      ? (time.length <= 4
        ? fitText(323, 347, 146, stampTxt, `class="cd" font-size="32" fill="${PAPER}"`) + `<text x="462" y="346" text-anchor="end" font-size="25" font-weight="700" fill="${PAPER}">${esc(time)}</text>`
        : fitText(316, 347, 132, stampTxt, `class="cd" font-size="32" fill="${PAPER}"`) + `<text x="462" y="346" text-anchor="end" font-size="24" font-weight="700" fill="${PAPER}">${esc(time)}</text>`)
      : fitText(358, 347, 170, stampTxt, `class="cd" font-size="32" fill="${PAPER}"`);
    return passTop() + sc(358, 404, K, items) +
      `<ellipse cx="358" cy="400" rx="30" ry="6" fill="#000" opacity=".25"/>
      <path d="M334 398Q334 386 358 386Q382 386 382 398Z" fill="#3a3733" ${O(2.6)}/>
      <path d="M358 386V186" stroke="${INK}" stroke-width="6.5" stroke-linecap="round"/><path d="M358 386V188" stroke="#cfc9bf" stroke-width="2.6" stroke-linecap="round"/>
      <g class="slip a"><g transform="rotate(-3 358 290)">
        <path d="M204 196H512V364${'l-8 8-8-8'.repeat(19)}l-4 6Z" fill="${PAPER}" ${O()}/>
        <circle cx="358" cy="208" r="5" fill="#3a3733"/>
        ${fitText(358, 236, Math.min(146, kLbl.length * 11.2), kLbl, 'font-size="15" font-weight="700" fill="#6b665d"')}
        ${nm ? fitText(nx, 292, nw, num, `font-size="56" font-weight="700" fill="${INK}"`) + fitText(362 + nmW / 2, 292, nmW, nm, `class="cd" font-size="${nmFs}" fill="${INK}"`)
          : fitText(358, 292, Math.min(200, num.length * 32.7), num, `font-size="56" font-weight="700" fill="${INK}"`)}
        <g class="pst a"><g transform="rotate(-4 358 336)"><rect x="232" y="306" width="252" height="60" rx="8" fill="${INK}"/>
          <rect x="237.5" y="311.5" width="241" height="49" rx="5" fill="none" stroke="${PAPER}" stroke-width="1.8" opacity=".8"/>
          ${stamp}</g></g>
      </g></g>`;
  }

  /* ── street (delivery, "out"): the bag drops into the e-bike's box → lid shuts → headlight on → it rides ── */
  const limb = (a: Pt, b: Pt, w: number, col: string) => {
    const d = `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
    return `<path d="${d}" stroke="${INK}" stroke-width="${w + 6}" stroke-linecap="round"/><path d="${d}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  const wheel = ([cx, cy]: Pt) => `<circle cx="${cx}" cy="${cy}" r="41" fill="${INK}"/>
    <g class="whl a"><circle cx="${cx}" cy="${cy}" r="30" fill="#ddd8cf" ${O(2.4)}/>
      <path d="M${cx - 28} ${cy}H${cx + 28}M${cx} ${cy - 28}V${cy + 28}M${cx - 20} ${cy - 20}L${cx + 20} ${cy + 20}M${cx - 20} ${cy + 20}L${cx + 20} ${cy - 20}" stroke="#9a948a" stroke-width="2"/>
      <rect x="${cx - 4}" y="${cy - 27}" width="8" height="6" rx="1.5" fill="#f08a24"/>
      <circle cx="${cx}" cy="${cy}" r="7" fill="${INK}"/></g>`;
  function ebike(): string {
    // faces RIGHT: headlight + handlebar on the right, delivery box over the rear wheel on the left
    const R: Pt = [228, 404], F: Pt = [456, 404], Bt: Pt = [336, 410], FRAME = '#f2b632';
    const tubes: Array<[Pt, Pt]> = [[R, Bt], [R, [300, 330]], [Bt, [298, 318]], [Bt, [434, 338]], [[300, 338], [430, 320]], [[428, 306], [436, 342]], [[436, 342], F]];
    const tp = (w: number, col: string) => tubes.map(([a, b]) => `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`).join('');
    return `<g class="bike a"><g transform="translate(122 0)">
      <path class="spd" d="M66 346H140M40 362H128" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/><path class="spd" d="M60 404H150M84 424H156" stroke="#e9e1cf" stroke-width="3.6" stroke-linecap="round"/>
      <path class="beam" d="M452 312L600 282V352L452 326Z" fill="#fff2b0" opacity=".7"/>
      <ellipse cx="342" cy="446" rx="150" ry="7" fill="#000" opacity=".3"/>${wheel(R)}${wheel(F)}
      <path d="M170 338H302M184 338L228 404M266 338L228 404" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>
      <g class="kbIn a">${sc(227, 262, 0.4, bagClosed(227, 262))}</g>
      <rect x="160" y="232" width="134" height="106" rx="6" fill="${RED}" ${O()}/>
      <rect x="168" y="232" width="118" height="9" fill="#4a0a12"/>
      <path d="M160 300H294" stroke="#e9e4da" stroke-width="7"/><path d="M160 300H294" stroke="${INK}" stroke-width="1.4" stroke-dasharray="7 5" opacity=".5"/>
      <rect x="196" y="252" width="62" height="30" rx="3" fill="${PAPER}" ${O(2.2)}/>
      ${fitText(227, 273, 42, 'HOT', `class="cd" font-size="18" fill="${RED}"`)}
      <rect x="152" y="312" width="9" height="18" rx="2.5" fill="#ff3b4c" ${O(2.2)}/>
      <g class="blid a"><rect x="156" y="220" width="142" height="14" rx="4" fill="#a8101f" ${O()}/><path d="M210 220q17-12 34 0" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/></g>
      ${tp(15, INK)}${tp(8.5, FRAME)}
      <g transform="rotate(-36 384 374)"><rect x="348" y="364" width="74" height="19" rx="6" fill="#2b2825" ${O(2.4)}/><circle cx="412" cy="373.5" r="2.6" fill="#7ee08f"/></g>
      <circle cx="${Bt[0]}" cy="${Bt[1]}" r="13" fill="#cfc9bf" ${O(2.6)}/>
      <path d="M298 318L294 306" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
      <path d="M272 306Q290 296 322 302L320 311Q296 313 274 313Z" fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M428 306L421 284M421 284H402" stroke="${INK}" stroke-width="7" stroke-linecap="round" fill="none"/>
      <rect x="438" y="308" width="16" height="16" rx="4" class="hl" ${O(2.4)}/>
      ${limb([304, 300], [372, 322], 23, PANTS)}${limb([372, 322], [356, 414], 19, PANTS)}
      <path d="M${Bt[0]} ${Bt[1]}L356 426" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
      <path d="M340 418H378Q384 418 384 424V428H340Z" fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      ${limb([310, 292], [356, 248], 40, SLATE)}
      <path d="M318 296L350 262" stroke="#6d7b82" stroke-width="3.4" stroke-linecap="round"/>
      ${limb([370, 238], [378, 222], 14, SKIN)}
      <g transform="translate(378 224) scale(1.16) translate(-378 -224)">
      <path d="M367 206C366 194 376 188 388 188C398 188 404 194 405 203L407 206L411 213Q412 216 408 216L406 217Q407 221 404 224Q401 229 392 229Q384 229 378 225Q370 221 367 206Z" fill="${SKIN}" ${O()}/>
      <path d="M396 218.5Q401.5 220.5 406.5 217.5Q404.5 224.5 400 224.5Q396.5 224.5 396 218.5Z" fill="#7a2a1e" stroke="#3a1a10" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M397.5 219.6Q401.5 221 405 219" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      <circle cx="397.5" cy="205.5" r="3.3" fill="${INK}"/><circle cx="398.6" cy="204.4" r="1" fill="#fff"/>
      <path d="M391 199.5q5.5-3.5 11 0" stroke="#4a2e1e" stroke-width="2.8" fill="none" stroke-linecap="round"/>
      <path d="M376 196L384 212L390 227" stroke="${INK}" stroke-width="6.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M376 196L384 212L390 227" stroke="#3b3f44" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="380" y="208" width="8" height="7" rx="1.5" fill="#9aa1a6" stroke="${INK}" stroke-width="1.8" transform="rotate(-20 384 211.5)"/>
      <path d="M362 206C359 186 374 176 390 177C404 178 412 186 413 196L401 197C396 192 389 192 380 195C373 197 369 202 368 208Z" fill="${PAPER}" ${O()}/>
      <path d="M366 196C373 185 389 181 404 186" stroke="${RED}" stroke-width="5" fill="none" stroke-linecap="round"/>
      <path d="M380 196C384 184 396 176 412 175C419 175 425 177 428 181L425 190C417 186 404 187 392 197Z" fill="#5f8c9c" fill-opacity=".82" ${O(2.4)}/>
      <path d="M389 189C394 183 403 180 413 179.5" stroke="#e9f6fa" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <path d="M418 181.5L421 182.5" stroke="#e9f6fa" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="383.5" cy="194" r="3" fill="#3b3f44" stroke="${INK}" stroke-width="1.6"/></g>
      ${limb([358, 250], [394, 272], 15, SLATE)}${limb([394, 272], [409, 283], 13, SLATE)}
      <circle cx="410" cy="283" r="8" fill="${INK}"/>
    </g></g>`;
  }
  /* the name painted on the window: 1 word = big only; 2 words = small + big; 3+ words = first small, the rest big */
  function storefront(cx: number): string {
    const w = inp.restaurantName.toUpperCase().split(/\s+/).filter(Boolean);
    if (!w.length) return '';
    const small = w.length > 1 ? w[0] : '', bigW = w.length > 1 ? w.slice(1) : w, big = bigW.join(' ');
    // the big line stays inside x 58..262 so it never runs into the e-bike's box (starts near x 278)
    const MAXW = 204, cap = small ? 76 : 84;
    const fit = (len: number, c: number) => f1(Math.min(c, MAXW / (len * 0.48)));
    const fs = fit(big.length, cap);
    // a long multi-word name goes on two balanced lines when that gives clearly bigger letters ("LA / ESPERANZA")
    let lines = [big], lfs = fs;
    if (bigW.length > 1) {
      let best: string[] = [];
      for (let k = 1; k < bigW.length; k++) {
        const pair = [bigW.slice(0, k).join(' '), bigW.slice(k).join(' ')];
        if (!best.length || Math.max(...pair.map((t) => t.length)) < Math.max(...best.map((t) => t.length))) best = pair;
      }
      const fs2 = fit(Math.max(...best.map((t) => t.length)), small ? 60 : 70);
      if (fs2 >= fs * 1.2) { lines = best; lfs = fs2; }
    }
    const n = small.length, sfs = f1(Math.min(22, 200 / (Math.max(1, n) * 0.5))), ls = n <= 3 ? 1.5 : f1(Math.max(0, Math.min(7, (200 - n * sfs * 0.48) / Math.max(1, n - 1))));
    const lh = lfs * 0.96, y1 = small ? 168 + lfs * 0.84 : 224 - (lines.length - 1) * lh / 2;
    return (small ? `<text x="${f1(cx + ls / 2)}" y="160" text-anchor="middle" class="cd" font-size="${sfs}" letter-spacing="${ls}" fill="${PAPER}">${esc(small)}</text>` : '') +
      lines.map((t, k) => fitText(cx, f1(y1 + k * lh), Math.min(MAXW, t.length * lfs * 0.526), t, `class="cd" font-size="${lfs}" fill="${RED}"`)).join('');
  }
  function curbSVG(): string {
    let scallops = '';
    for (let i = 0; i < 23; i++) { const x0 = -4 + i * 32; scallops += `M${x0} 64h32a16 14 0 0 1 -32 0Z`; }
    return `<rect width="716" height="472" fill="#ece3d1"/>
      <rect x="-4" y="0" width="724" height="64" fill="url(#ks-awn)" ${O()}/>
      <path d="M-4 64H720" stroke="${INK}" stroke-width="3.2"/>
      <path d="${scallops}" fill="${RED}" ${O(2.6)}/>
      <rect x="34" y="112" width="300" height="196" rx="4" fill="#2a2723" ${O()}/>
      <path d="M60 112L120 112L40 260L34 260L34 160ZM150 112L176 112L80 308L60 308Z" fill="#fff" opacity=".07"/>
      ${storefront(160)}
      <rect x="356" y="112" width="96" height="226" rx="3" fill="#2a2723" ${O()}/><rect x="366" y="124" width="76" height="200" rx="2" fill="#35312c"/>
      <rect x="428" y="210" width="8" height="40" rx="4" fill="#d6d0c6" ${O(2.2)}/>
      <rect x="482" y="112" width="200" height="140" rx="4" fill="#2a2723" ${O()}/><path d="M500 112L540 112L486 220L482 220ZM560 112L578 112L516 252L500 252Z" fill="#fff" opacity=".07"/>
      <rect x="-4" y="338" width="724" height="34" fill="#d9d2c6" ${O()}/>
      <path d="M110 338v34M290 338v34M470 338v34M650 338v34" stroke="#bdb5a8" stroke-width="2"/>
      <rect x="-4" y="372" width="724" height="10" fill="#aaa194" ${O()}/>
      <rect x="-4" y="382" width="724" height="96" fill="#46423d"/>
      <path d="M10 458h54M120 458h54M230 458h54M340 458h54M450 458h54M560 458h54M670 458h54" stroke="#e9e1cf" stroke-width="6"/>
      <g class="bikeZ">${ebike()}</g>`;
  }
  /* the front door: bell + bag on the mat; delivered = confetti once + porch light goes low */
  function confetti(): string {
    // deterministic (same drawing on every render), seeded from the order number
    let seed = 0;
    for (const ch of inp.num || 'x') seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const cols = [RED, INK, '#f2b632', PAPER, RED, '#f2b632'];
    let s = '';
    for (let i = 0; i < 26; i++) {
      const a = (-160 + rnd() * 140) * Math.PI / 180, v = 90 + rnd() * 120;
      const x = f1(Math.cos(a) * v), y = f1(Math.sin(a) * v), col = cols[i % cols.length];
      s += `<rect class="cf a" x="${f1(356 + rnd() * 12)}" y="${f1(318 + rnd() * 10)}" width="${i % 3 ? 7 : 5}" height="${i % 3 ? 12 : 9}" rx="1.5" fill="${col}" stroke="${INK}" stroke-width="${col === PAPER ? 1.4 : 0}" style="--x:${x}px;--y:${y}px;--r:${Math.round(-260 + rnd() * 520)}deg;--dl:${(rnd() * 0.25).toFixed(2)}s"/>`;
    }
    return s;
  }
  function doorSVG(): string {
    const hn = inp.houseNumber;
    return `<rect width="716" height="472" fill="url(#ks-bricks)"/>
      <circle class="porch" cx="176" cy="168" r="150" fill="url(#ks-porchG)"/>
      <rect x="232" y="40" width="252" height="372" fill="#e6ddcc" ${O()}/>
      <rect x="258" y="54" width="200" height="30" fill="#2a2723" ${O(2.6)}/>
      ${hn ? fitText(358, 76, Math.min(150, hn.length * 14.4), hn, 'font-size="19" font-weight="700" fill="#d9a93c"') : ''}
      <rect x="258" y="92" width="200" height="320" fill="${INK}" ${O()}/>
      <rect x="278" y="110" width="72" height="104" rx="2" fill="#2b2824" stroke="#45413b" stroke-width="2.6"/><rect x="366" y="110" width="72" height="104" rx="2" fill="#2b2824" stroke="#45413b" stroke-width="2.6"/>
      <rect x="278" y="242" width="72" height="112" rx="2" fill="#2b2824" stroke="#45413b" stroke-width="2.6"/><rect x="366" y="242" width="72" height="112" rx="2" fill="#2b2824" stroke="#45413b" stroke-width="2.6"/>
      <rect x="320" y="222" width="76" height="11" rx="2" fill="#d9a93c" ${O(2.2)}/>
      <rect x="428" y="236" width="12" height="34" rx="5" fill="#d9a93c" ${O(2.2)}/><circle cx="434" cy="262" r="7" fill="#e8bd55" ${O(2.2)}/>
      <rect x="262" y="372" width="192" height="36" fill="#c99b3f" ${O(2.6)}/>
      <rect x="168" y="132" width="16" height="56" rx="3" fill="${INK}"/>
      <path d="M160 122H196L190 132H166Z" fill="${INK}" ${O(2.4)}/>
      <path class="lantern" d="M164 134H192L188 182H168Z" ${O(2.6)}/>
      <path d="M178 134V182M166 158H190" stroke="${INK}" stroke-width="2"/>
      <rect x="164" y="182" width="28" height="7" rx="2" fill="${INK}"/>
      <rect x="500" y="214" width="18" height="34" rx="4" fill="#d9a93c" ${O(2.4)}/>
      <circle class="bbtn a" cx="509" cy="231" r="5" fill="${PAPER}" ${O(1.8)}/>
      <path class="bw a" style="--d:0" d="M528 219q9 12 0 24" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path class="bw a" style="--d:.12" d="M540 211q15 20 0 40" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path class="bw a" style="--d:.24" d="M552 203q21 28 0 56" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>
      <rect x="-4" y="408" width="724" height="34" fill="#d1c8b8" ${O()}/>
      <rect x="-4" y="442" width="724" height="36" fill="#b7ad9c" ${O()}/>
      <path d="M276 412H440L462 438H254Z" fill="#c49a5c" ${O(2.8)}/>
      <path d="M284 417H432L446 433H270Z" fill="none" stroke="#8a6233" stroke-width="2.4"/>
      <ellipse cx="362" cy="427" rx="48" ry="6" fill="#000" opacity=".22"/>
      <g class="dbag a">${sc(330, 428, 0.6, bagClosed(330, 428))}${drinksP.map((u, j) => sc(414 + j * 40, 428, 0.56, packOf(u, 414 + j * 40, 428, 'static'))).join('')}</g>
      ${inp.confetti ? confetti() : ''}
      <rect class="dimD" width="716" height="472" fill="#0f0d0b"/>`;
  }

  const DEFS = `<defs>
    <pattern id="ks-tiles" width="56" height="28" patternUnits="userSpaceOnUse"><rect width="56" height="28" fill="#f2ebdc"/><path d="M0 .75H56M0 14.75H56M.75 0V14M28.75 14V28" stroke="#ddd1ba" stroke-width="1.5"/></pattern>
    <pattern id="ks-bricks" width="48" height="20" patternUnits="userSpaceOnUse"><rect width="48" height="20" fill="#d9c7ab"/><rect x="1" y="1" width="46" height="8" rx="1" fill="#ad6a52"/><rect x="-23" y="11" width="46" height="8" rx="1" fill="#a6644d"/><rect x="25" y="11" width="46" height="8" rx="1" fill="#b27058"/></pattern>
    <pattern id="ks-mesh" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 .5H8M.5 0V8" stroke="#6f6a62" stroke-width="1.6"/></pattern>
    <pattern id="ks-awn" width="64" height="10" patternUnits="userSpaceOnUse"><rect width="32" height="10" fill="${RED}"/><rect x="32" width="32" height="10" fill="${PAPER}"/></pattern>
    <radialGradient id="ks-gGlow" cx="50%" cy="70%" r="65%"><stop offset="0" stop-color="#ff7a2a" stop-opacity=".5"/><stop offset="1" stop-color="#ff7a2a" stop-opacity="0"/></radialGradient>
    <radialGradient id="ks-pilotG"><stop offset="0" stop-color="#ff6a2a" stop-opacity=".85"/><stop offset="1" stop-color="#ff6a2a" stop-opacity="0"/></radialGradient>
    <linearGradient id="ks-cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4d6" stop-opacity=".5"/><stop offset="1" stop-color="#fff4d6" stop-opacity="0"/></linearGradient>
    <radialGradient id="ks-porchG"><stop offset="0" stop-color="#ffd27a" stop-opacity=".7"/><stop offset=".45" stop-color="#ffc25a" stop-opacity=".22"/><stop offset="1" stop-color="#ffc25a" stop-opacity="0"/></radialGradient>
  </defs>`;

  const sceneId = inp.scene;
  const line = () => `<g class="gL">${lineSVG(plan, sceneId === 'kitchen', en, sceneId === 'wait' || sceneId === 'kitchen')}</g>`;
  switch (sceneId) {
    case 'wait':
    case 'kitchen': return DEFS + line();
    case 'plating': return DEFS + line() + `<g class="gP">${packSVG()}</g>`;
    case 'up': return DEFS + line() + `<g class="gR">${upSVG()}</g>`;
    case 'home': return DEFS + line() + `<g class="gH">${homeSVG()}</g>`;
    case 'curb': return DEFS + `<g class="gC">${curbSVG()}</g>`;
    case 'door':
    case 'handed': return DEFS + `<g class="gD">${doorSVG()}</g>`;
  }
}

