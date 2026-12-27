/**
 * Scripts never run in the editor. Each one is shown there as a labelled box that holds its
 * code, and goes back into the file as it was when the page is saved.
 */
const OPEN = "<!-- code -->";
const CLOSE = "<!-- /code -->";
const MARKED = /<!-- code -->([\s\S]*?)<!-- \/code -->/g;
const LOOSE = /<(script|style|noscript)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>/gi;
const BOX = /<div\b[^>]*?\sdata-ossite-code="([^"]*)"[^>]*>\s*<\/div>/g;

const box = (code) => `<div data-ossite-code="${Buffer.from(code).toString("base64")}"></div>`;

export const toBoxes = (html) => html.replace(MARKED, (_, code) => box(code)).replace(LOOSE, (code) => box(code));

export const fromBoxes = (html) =>
  html.replace(BOX, (_, encoded) => {
    const code = Buffer.from(encoded, "base64").toString().replaceAll(OPEN, "").replaceAll(CLOSE, "");
    return OPEN + code + CLOSE;
  });
