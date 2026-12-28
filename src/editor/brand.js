/** Colors of a site as a whole. A theme is five colors. The others follow from them. */
const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const toHex = (values) => "#" + values.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("");
export const mix = (a, b, share) => toHex(channels(a).map((value, i) => value + (channels(b)[i] - value) * share));

const COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;

/** "#abc", "#aabbccdd" and "rgb(1, 2, 3)" as a color and a transparency of two digits, or none. */
export function parseColor(text) {
  const given = text.trim().toLowerCase();
  if (given.startsWith("#")) {
    const full = given.length < 6 ? "#" + [...given.slice(1)].map((c) => c + c).join("") : given;
    return /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/.test(full) ? { color: full.slice(0, 7), alpha: full.slice(7) } : null;
  }
  const parts = given.match(/[\d.]+%?/g) ?? [];
  if (!/^rgba?\(/.test(given) || parts.length < 3 || parts.slice(0, 3).some((part) => part.endsWith("%"))) return null;
  const alpha = parts[3] === undefined ? 1 : parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : Number(parts[3]);
  return { color: toHex(parts.slice(0, 3).map(Number)), alpha: alpha === 1 ? "" : toHex([alpha * 255]).slice(1) };
}

export const firstColor = (value) => parseColor(String(value ?? "").match(COLOR)?.[0] ?? "")?.color;

const light = (hex) => {
  const [r, g, b] = channels(hex).map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
export const isDark = (hex) => light(hex) < 0.18;
const onto = (hex) => (contrast("#ffffff", hex) >= contrast("#0d1526", hex) ? "#ffffff" : "#0d1526");

/** What sections.css is written in, and what a new site starts with. */
export const START = { background: "#ffffff", text: "#1b2330", button: "#1b2330", link: "#2456c4", second: "#12a594", soft: "#56617a", line: "#dfe4ec", tint: "#f2f4f8", deep: "#0d1526" };

export function complete({ background, text, button, link, second }) {
  const dark = isDark(background);
  const all = {
    background, text, button, link, second,
    soft: mix(text, background, 0.32), line: mix(background, text, dark ? 0.16 : 0.13), tint: mix(background, text, dark ? 0.05 : 0.045),
    deep: dark ? mix(background, "#ffffff", 0.09) : mix(text, "#000000", 0.3),
  };
  // Two jobs with the very same color couldn't be told apart when the theme changes again.
  const taken = new Set([background, text]);
  for (const role of ["link", "second", "soft", "line", "tint", "deep"]) {
    while (taken.has(all[role])) all[role] = toHex(channels(all[role]).map((value, i) => (i === 2 ? (value + 1) % 256 : value)));
    taken.add(all[role]);
  }
  return all;
}

/** Where the colors in use can be read from: a name in styles.css, and one of its styles. */
export const WHERE = {
  background: [".site", ["background-color"]], text: [".site", ["color"]], button: [".button", ["background-color"]], link: ["a", ["color"]],
  soft: [".site-footer", ["color"]], line: [".site-header", ["border-bottom-color", "border-bottom"]], tint: [".hero", ["background-color"]],
};

/**
 * One rule's styles, moved from one set of colors to another. A color only changes where it has
 * the same job, so white text on a button stays white when the page's background turns dark.
 */
export function recolor(selector, style, from, to) {
  const next = {};
  const swap = (value, roles) => value.replace(COLOR, (found) => {
    const parsed = parseColor(found);
    const role = parsed && roles.find((one) => from[one] === parsed.color);
    return role ? to[role] + parsed.alpha : found;
  });
  const isButton = /\.(?:button|step-number|menu-button)(?::hover)?$/.test(selector);
  for (const [name, value] of Object.entries(style)) {
    if (typeof value !== "string") next[name] = value;
    else if (name === "color") next[name] = isButton ? onto(to.button) : swap(value, ["link", "text", "soft", "deep"]);
    else if (/^(?:background|box-shadow|fill|stroke)/.test(name)) next[name] = swap(value, isButton ? ["button"] : ["background", "tint", "link", "second", "deep", "line", "soft"]);
    else if (/^(?:border|outline)/.test(name)) next[name] = swap(value, ["line", "link", "second", "deep", "text"]);
    else next[name] = value;
  }
  return next;
}

export const fonts = {
  "System": "system-ui, sans-serif",
  "Hanken Grotesk": '"Hanken Grotesk", system-ui, sans-serif',
  "Humanist": 'Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", source-sans-pro, sans-serif',
  "Rounded": 'ui-rounded, "Hiragino Maru Gothic ProN", Quicksand, Comfortaa, Manjari, "Arial Rounded MT Bold", Calibri, source-sans-pro, sans-serif',
  "Serif": 'Charter, "Bitstream Charter", "Sitka Text", Cambria, serif',
  "Old style": '"Iowan Old Style", "Palatino Linotype", "URW Palladio L", P052, serif',
  "Mono": 'ui-monospace, "Cascadia Code", "Source Code Pro", Menlo, Consolas, "DejaVu Sans Mono", monospace',
};
