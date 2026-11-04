// Generates app/theme-dark.css from app/globals.css.
//
// Every light surface, border, and dark text color in the global stylesheet gets a dark counterpart that applies
// only under :root[data-theme="dark"]. Brand colors (strong blues, greens, reds) are kept. Anything printed or drawn
// on the blueprint sheet stays light, because it represents paper.
//
// Run after changing app/globals.css:   node scripts/generate-dark-theme.mjs
import { readFileSync, writeFileSync } from "node:fs";

const SOURCE = new URL("../app/globals.css", import.meta.url);
const TARGET = new URL("../app/theme-dark.css", import.meta.url);
const PREFIX = ':root[data-theme="dark"]';
// :where() adds no specificity, so each dark rule has the same weight as the light rule it shadows. Loaded after
// globals.css it wins over that rule, while light-only state rules (pressed, active, selected) still win over it.
const SCOPE = ':where(:root[data-theme="dark"])';

// Paper-like or marketing areas that keep their light look in dark mode.
const KEEP_LIGHT = /rd-(rack|hole|u-line|u-label|drop|body|device|other-label|decor|port|notch|cord)|blueprint-sheet|plan-window|placed-device|device-layer|mini-fov|line-run-(layer|draw-layer|segment-label|total-label)|door-package-marker|photo-marker|marker-|sheet-(legend|title-block|brand|number|print-info|project-info)|plan-(legend|title-block|grid)|report-sheet|note-sheet-preview|service-report|report-(letterhead|logo|company|title|parties|totals|note|signoff|signed|sigline|fineprint)|signature-canvas|document-paper|\.hero|home-hero|landing|home-legal|home-nav|home-capability|capability-|catalog-strip|trust-line|role-pills|device-dock|dock-card|nav-cta|blueprint-sheet-preview|^html|^body|^\*/;

// ---------- color math ----------
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
function parseColor(text) {
  const value = text.trim().toLowerCase();
  if (value === "white") return { r: 255, g: 255, b: 255, a: 1 };
  let match = /^#([0-9a-f]{3,8})$/.exec(value);
  if (match) {
    let hex = match[1];
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map(char => char + char).join("");
    if (hex.length !== 6 && hex.length !== 8) return null;
    return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1 };
  }
  match = /^rgba?\(([^)]+)\)$/.exec(value);
  if (match) {
    const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.some(Number.isNaN)) return null;
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
  }
  return null;
}
function toHsl({ r, g, b }) {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb), l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  return { h: h * 60, s, l };
}
function fromHsl({ h, s, l }, a) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const channel = (value) => Math.round((value + m) * 255);
  return a < 1 ? `rgba(${channel(r)},${channel(g)},${channel(b)},${+a.toFixed(3)})` : `#${[channel(r), channel(g), channel(b)].map(v => v.toString(16).padStart(2, "0")).join("")}`;
}
const isBrand = ({ s, l }) => s > 0.55 && l > 0.3 && l < 0.7;

/** Light surfaces become deep navy-slate; tints keep their hue. Dark surfaces are left alone. */
function darkSurface(color) {
  const hsl = toHsl(color);
  if (hsl.l < 0.6 || isBrand(hsl)) return null;
  const l = 0.1 + (1 - hsl.l) * 0.85;
  const s = hsl.s < 0.15 ? 0.28 : Math.min(hsl.s, 0.45);
  const h = hsl.s < 0.15 ? 212 : hsl.h;
  return fromHsl({ h, s, l: clamp(l, 0.08, 0.32) }, color.a);
}
/** Light borders become a quiet line a step above the surface. */
function darkBorder(color) {
  const hsl = toHsl(color);
  if (hsl.l < 0.6 || isBrand(hsl)) return null;
  return fromHsl({ h: hsl.s < 0.15 ? 212 : hsl.h, s: Math.min(Math.max(hsl.s, 0.2), 0.4), l: clamp(0.2 + (1 - hsl.l) * 0.6, 0.18, 0.36) }, color.a);
}
/** Dark text becomes light text; colored text keeps its hue. Light text is left alone. */
function lightText(color) {
  const hsl = toHsl(color);
  if (hsl.l > 0.58) return null;
  if (isBrand(hsl)) return fromHsl({ ...hsl, l: clamp(hsl.l + 0.18, 0, 0.78) }, color.a);
  return fromHsl({ h: hsl.h, s: Math.min(hsl.s, 0.55), l: clamp(0.96 - hsl.l * 0.72, 0.6, 0.94) }, color.a);
}

const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite\b/g;
function mapValue(value, mapper) {
  let changed = false;
  const result = value.replace(COLOR, (text) => { const color = parseColor(text); const next = color && mapper(color); if (next) { changed = true; return next; } return text; });
  return changed ? result : null;
}
function darkDeclaration(property, value) {
  const prop = property.trim().toLowerCase();
  if (prop === "background" || prop === "background-color" || prop === "background-image") return mapValue(value, darkSurface);
  if (prop === "color" || prop === "fill" || prop === "caret-color" || prop === "-webkit-text-fill-color") return mapValue(value, lightText);
  if (prop.startsWith("border") || prop === "outline" || prop === "outline-color" || prop === "column-rule" || prop === "text-decoration-color") return mapValue(value, darkBorder);
  if (prop === "box-shadow") return mapValue(value, (color) => { const hsl = toHsl(color); return hsl.l > 0.85 && color.a < 1 ? fromHsl({ h: 212, s: 0.3, l: 0.2 }, color.a) : null; });
  return null;
}

// ---------- a small CSS walker (rules, @media blocks; other at-rules skipped) ----------
function walk(css) {
  const out = [];
  let i = 0;
  const skipBlock = () => { let depth = 0; for (; i < css.length; i += 1) { if (css[i] === "{") depth += 1; else if (css[i] === "}") { depth -= 1; if (depth === 0) { i += 1; return; } } } };
  function rules(end, media) {
    while (i < end) {
      if (css.startsWith("/*", i)) { const close = css.indexOf("*/", i + 2); i = close < 0 ? end : close + 2; continue; }
      if (/\s/.test(css[i]) || css[i] === "}") { i += 1; continue; }
      if (css[i] === "@") {
        const brace = css.indexOf("{", i), semi = css.indexOf(";", i);
        if (semi >= 0 && (brace < 0 || semi < brace)) { i = semi + 1; continue; }
        const head = css.slice(i, brace).trim();
        if (/^@media/i.test(head)) {
          let depth = 0, j = brace;
          for (; j < css.length; j += 1) { if (css[j] === "{") depth += 1; else if (css[j] === "}") { depth -= 1; if (depth === 0) break; } }
          i = brace + 1; rules(j, head); i = j + 1;
        } else skipBlock();
        continue;
      }
      const brace = css.indexOf("{", i);
      if (brace < 0 || brace > end) { i = end; break; }
      const close = css.indexOf("}", brace);
      out.push({ media, selector: css.slice(i, brace).replace(/\/\*[\s\S]*?\*\//g, "").trim(), body: css.slice(brace + 1, close) });
      i = close + 1;
    }
  }
  rules(css.length, null);
  return out;
}

/** Dark rules for every rule in `css` whose selectors pass `include`, grouped by media query. */
function darkRules(css, { prefix, include }) {
  const blocks = new Map();
  let count = 0;
  for (const rule of walk(css)) {
    if (!rule.selector || /^(from|to)\b/.test(rule.selector) || /^\d+%/.test(rule.selector)) continue;
    const selectors = rule.selector.split(",").map(s => s.trim()).filter(s => s && include(s));
    if (!selectors.length) continue;
    const declarations = [];
    for (const part of rule.body.split(";")) {
      const colon = part.indexOf(":");
      if (colon < 0) continue;
      const property = part.slice(0, colon), value = part.slice(colon + 1);
      const important = /!important/.test(value);
      const next = darkDeclaration(property, value.replace(/!important/, ""));
      if (next) declarations.push(`${property.trim()}:${next.trim()}${important ? " !important" : ""}`);
    }
    if (!declarations.length) continue;
    const key = rule.media || "";
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(`${selectors.map(s => `${prefix} ${s}`).join(",")}{${declarations.join(";")}}`);
    count += 1;
  }
  let output = "";
  for (const [media, rules] of blocks) output += media ? `${media}{\n${rules.join("\n")}\n}\n` : `${rules.join("\n")}\n`;
  return { output, count };
}

// 1. The global stylesheet → app/theme-dark.css
const globalRules = darkRules(readFileSync(SOURCE, "utf8"), { prefix: SCOPE, include: (selector) => !KEEP_LIGHT.test(selector) && !selector.startsWith(":root") });
const header = `/* Generated by scripts/generate-dark-theme.mjs from app/globals.css. Do not edit by hand; edit the generator or globals.css and run it again. */\n`;
const base = `${PREFIX}{color-scheme:dark;--ink:#e6eef6;--paper:#0b1520;--line:#24384c;--muted:#93a6b8}\n${PREFIX} body{background:#0b1520;color:#e6eef6}\n${PREFIX} input,${PREFIX} select,${PREFIX} textarea{background-color:#122131;color:#e6eef6;border-color:#2b4359}\n${PREFIX} input::placeholder,${PREFIX} textarea::placeholder{color:#6f849a}\n`;
writeFileSync(TARGET, header + base + globalRules.output);
console.log(`Wrote ${globalRules.count} dark rules to app/theme-dark.css`);

// 2. CSS modules: class names are hashed, so their dark rules are written into the same file between markers.
//    Only the editing UI is themed; the proposal preview is paper and stays white.
const MODULES = [
  { file: "../app/projects/[projectId]/proposal/proposal.module.css", include: /^\.(toolbar|saveState|editor|card|fields|field|check|hint|linkButton|adjustRow|notice|statusBadge|statusLine|statusActions|history|historyRow|lockSet)\b/ },
];
const START = "/* dark-theme:start (generated by scripts/generate-dark-theme.mjs) */", END = "/* dark-theme:end */";
for (const module of MODULES) {
  const url = new URL(module.file, import.meta.url);
  const source = readFileSync(url, "utf8");
  const original = source.includes(START) ? source.slice(0, source.indexOf(START)).trimEnd() + "\n" : source.trimEnd() + "\n";
  const rules = darkRules(original, { prefix: `:global(${SCOPE})`, include: (selector) => module.include.test(selector) });
  writeFileSync(url, `${original}\n${START}\n${rules.output}${END}\n`);
  console.log(`Wrote ${rules.count} dark rules into ${module.file.replace("../", "")}`);
}
