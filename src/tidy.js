/** Puts the editor's one-line output on several lines, so changes are easy to read in Git. */
export function tidyCss(css) {
  let out = "";
  let depth = 0;
  let quote = "";
  let brackets = 0;
  const line = () => "\n" + "  ".repeat(depth);
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote || brackets) {
      out += c;
      if (c === "\\") out += css[++i] ?? "";
      else if (quote) quote = c === quote ? "" : quote;
      else if (c === ")") brackets--;
      else if (c === "(") brackets++;
      else if (c === '"' || c === "'") quote = c;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    if (c === "(") brackets++;
    if (c === "{") {
      depth++;
      out = out.trimEnd() + " {" + line();
    } else if (c === "}") {
      depth = Math.max(0, depth - 1);
      out = out.trimEnd() + line() + "}" + (depth ? line() : "\n\n");
    } else if (c === ";") {
      out = out.trimEnd() + ";" + line();
    } else if (!(/\s/.test(c) && /\s$/.test(out))) {
      out += c;
    }
  }
  return out.trim() + "\n";
}

// Only between tags where a line break can't show. A <div> can be set to sit in a line of text.
const BLOCK = "(?:main|header|footer|nav|section|article|h[1-6]|p|ul|ol|blockquote|figure)";
const BETWEEN = new RegExp(`(</${BLOCK}>|<${BLOCK}(?:\\s[^<>]*)?>)(?=</?${BLOCK}[\\s>])`, "g");

export const tidyHtml = (html) => (/<(?:pre|textarea)\b/i.test(html) ? html : html.replace(BETWEEN, "$1\n")).trim() + "\n";
