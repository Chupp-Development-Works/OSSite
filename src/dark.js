import { isDark, parseColor } from "./editor/brand.js";

/**
 * The other theme of a site: every color turned from light to dark or back, and nothing else.
 * Images stay what they are, and so does a section with a picture behind it, since its text was
 * chosen to be read on that picture.
 */
const NAMES = { white: "#ffffff", black: "#000000", gray: "#808080", grey: "#808080", silver: "#c0c0c0" };
const COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|(?<![\w#.-])(?:white|black|gr[ae]y|silver)(?![\w-])/gi;
const COLORED = /^(?:color|background(?:-color|-image)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?|outline(?:-color)?|column-rule(?:-color)?|text-decoration(?:-color)?|caret-color|accent-color|fill|stroke|-webkit-text-(?:fill|stroke)-color|--[\w-]+)$/;

// Oklab, where two colors that look equally light have the same number for it
const toLinear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const fromLinear = (value) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);
function toLab(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => toLinear(parseInt(hex.slice(at, at + 2), 16) / 255));
  const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function toRgb([light, a, b]) {
  const [l, m, s] = [light + 0.3963377774 * a + 0.2158037573 * b, light - 0.1055613458 * a - 0.0638541728 * b, light - 0.0894841775 * a - 1.291485548 * b].map((value) => value ** 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** White doesn't become pure black, which is hard on the eyes, and small steps near white stay visible. */
const darker = (light) => 0.16 + 0.84 * Math.max(0, 1 - light) ** 0.7;
const lighter = (light) => 1 - Math.max(0, (light - 0.16) / 0.84) ** (1 / 0.7);

export function turn(hex, toDark) {
  const [light, a, b] = toLab(hex);
  const next = Math.min(1, Math.max(0, toDark ? darker(light) : lighter(light)));
  // A color that a screen can't show at this lightness gets less strong until it can.
  for (let share = 1; ; share -= 0.05) {
    const rgb = toRgb([next, a * share, b * share]);
    if (share <= 0 || rgb.every((value) => value > -0.001 && value < 1.001)) {
      return "#" + rgb.map((value) => Math.round(255 * fromLinear(Math.min(1, Math.max(0, value)))).toString(16).padStart(2, "0")).join("");
    }
  }
}

const turnAll = (value, toDark) => value.replace(COLOR, (found) => {
  const parsed = parseColor(NAMES[found.toLowerCase()] ?? found);
  return parsed ? turn(parsed.color, toDark) + parsed.alpha : found;
});

/** Splits on a character, but not inside quotes or brackets. */
function split(text, at) {
  const parts = [""];
  let quote = "";
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") {
      parts[parts.length - 1] += c + (text[++i] ?? "");
      continue;
    }
    if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === at && !depth) {
      parts.push("");
      continue;
    }
    parts[parts.length - 1] += c;
  }
  return parts;
}

/** The rules in some CSS: what's before each brace, and what's between them. */
function* rulesIn(css) {
  let start = 0;
  let quote = "";
  let brackets = 0;
  let depth = 0;
  let open = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "\\") i++;
    else if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(") brackets++;
    else if (c === ")") brackets = Math.max(0, brackets - 1);
    else if (brackets) continue;
    else if (c === ";" && !depth) start = i + 1; // Such as @import, which has no colors.
    else if (c === "{" && !depth++) open = i;
    else if (c === "}" && depth && !--depth) {
      yield [css.slice(start, open).trim(), css.slice(open + 1, i)];
      start = i + 1;
    }
  }
}

/** An orange that's turned around is brown. Such a color reads well on dark and on light. */
function isStrong(hex) {
  const [light, a, b] = toLab(hex);
  return Math.hypot(a, b) > 0.1 && light > 0.4 && light < 0.9;
}

const plainName = (name) => name.replace(/::?[\w-]+(?:\([^)]*\))?/g, "").trim();
/**
 * The names of buttons and boxes in a strong color, with a text color that was chosen for it.
 * They keep both, also while someone points at them.
 */
function strongNames(css, found = new Set()) {
  for (const [name, body] of rulesIn(css)) {
    if (/^@(?:media|supports|container|layer)\b/i.test(name)) strongNames(body, found);
    else if (/(?:^|;)\s*color\s*:/i.test(body)) {
      const [, value = ""] = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i.exec(body) ?? [];
      const color = parseColor(value.match(COLOR)?.[0] ?? "");
      if (color && !color.alpha && isStrong(color.color)) for (const one of split(name, ",")) found.add(plainName(one));
    }
  }
  // The button in the menu is a button too, with its text color set apart.
  if (found.has(".button")) found.add(".site-menu a.menu-button").add(".has-menu .site-menu a.button");
  return found;
}

/**
 * The styles of one rule that have to do with color. A shorthand such as border also has a size
 * in it, which another rule may have changed, so only its color comes along.
 */
function colorsOf(body, toDark, keep) {
  const styles = split(body, ";").flatMap((one) => {
    const [, name, value] = /^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(one) ?? [];
    return name && COLORED.test(name.toLowerCase()) ? [[name.startsWith("--") ? name : name.toLowerCase(), value]] : [];
  });
  const picture = styles.some(([name, value]) => name.startsWith("background") && /url\(/i.test(value));
  return styles.flatMap(([name, given]) => {
    const important = /\s*!important$/i.test(given) ? " !important" : "";
    const plain = given.replace(/\s*!important$/i, "");
    const value = picture || keep ? plain : turnAll(plain, toDark);
    const only = value.match(COLOR);
    const write = (key, what) => `${key}:${what}${important}`;
    if (name.startsWith("--")) return only ? [write(name, value)] : [];
    if (name === "background") {
      if (/gradient\(|url\(/i.test(value)) return [write(name, value)];
      const color = only?.[0] ?? (/^(?:none|transparent|0)/i.test(value) ? "transparent" : value);
      return [write("background-image", "none"), write("background-color", color)];
    }
    if (/^(?:border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|outline|column-rule|text-decoration)$/.test(name)) return only ? [write(`${name}-color`, only.at(-1))] : [];
    return [write(name, value)];
  });
}

function turnCss(css, toDark, strong) {
  let out = "";
  for (const [name, body] of rulesIn(css)) {
    if (/^@(?:media|supports|container|layer)\b/i.test(name)) {
      if (/prefers-color-scheme/i.test(name)) continue; // Someone takes care of this by hand.
      const inside = turnCss(body, toDark, strong);
      if (inside) out += `${name}{${inside}}`;
    } else if (/^@(?:-webkit-)?keyframes\b/i.test(name)) {
      const next = turnAll(body, toDark);
      if (next !== body && !/url\(/i.test(body)) out += `${name}{${next}}`;
    } else if (name && !name.startsWith("@") && !body.includes("{")) {
      const styles = colorsOf(body, toDark, split(name, ",").every((one) => strong.has(plainName(one))));
      if (styles.length) out += `${name}{${styles.join(";")}}`;
    }
  }
  return out;
}

/** @returns {{ theme: "dark" | "light", css: string }} The theme that the site doesn't have yet. */
export function otherTheme(...sheets) {
  const css = sheets.join("\n").replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\/\*[\s\S]*?\*\//g, (_, text = "") => text);
  let background = "#ffffff";
  for (const [name, body] of rulesIn(css)) {
    if (!split(name, ",").some((one) => /^(?:html|body|\.site|body\.site)$/.test(one.trim()))) continue;
    for (const one of split(body, ";")) {
      const [, value] = /^\s*background(?:-color)?\s*:\s*([\s\S]+)$/.exec(one) ?? [];
      const color = parseColor(value?.match(COLOR)?.[0] ?? "");
      if (color) background = color.color;
    }
  }
  const toDark = !isDark(background);
  const theme = toDark ? "dark" : "light";
  // It goes in the page itself, where "</" would end it.
  return { theme, css: `:root{color-scheme:${theme}}${turnCss(css, toDark, strongNames(css))}`.replaceAll("</", "<\\/") };
}
