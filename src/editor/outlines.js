/** Names over the header, each section and the footer, so you can see where one ends and the next starts. */
export function setupOutlines({ editor, frame, parts, toggle }) {
  const cover = Object.assign(document.createElement("div"), { id: "names", hidden: true });
  frame.append(cover);
  const labels = new Map();

  function nameOf(part) {
    if (part === parts.header) return "Header";
    if (part === parts.footer) return "Footer";
    const words = part.getEl().querySelector("h1, h2, h3")?.textContent.replace(/\s+/g, " ").trim() ?? "";
    return words ? `Section: ${words.length > 30 ? `${words.slice(0, 28).trim()}...` : words}` : "Section";
  }

  function draw() {
    requestAnimationFrame(draw);
    const page = editor.Canvas.getFrameEl();
    if (cover.hidden || !parts.page || !page) return;
    const all = [parts.header, ...parts.page.components().models, parts.footer].filter((one) => one.getEl()?.nodeType === 1);
    for (const [part, label] of labels) {
      if (all.includes(part)) continue;
      label.remove();
      labels.delete(part);
    }
    const area = frame.getBoundingClientRect();
    const outer = page.getBoundingClientRect();
    const zoom = outer.width / page.offsetWidth || 1;
    for (const part of all) {
      let label = labels.get(part);
      if (!label) {
        label = Object.assign(document.createElement("button"), { type: "button", onclick: (event) => (event.shiftKey || event.ctrlKey || event.metaKey ? toggle(part) : editor.select(part)) });
        labels.set(part, label);
        cover.append(label);
      }
      const name = nameOf(part);
      if (label.textContent !== name) label.textContent = name;
      const box = part.getEl().getBoundingClientRect();
      const top = outer.top - area.top + box.top * zoom;
      const bottom = top + box.height * zoom;
      // It stays in view while any of its section is.
      label.hidden = bottom < 30 || top > area.height;
      // The header is low, and starts with the name or logo. So its label goes in the middle.
      const middle = part === parts.header ? (box.width * zoom - label.offsetWidth) / 2 : 0;
      label.style.transform = `translate(${outer.left - area.left + box.left * zoom + middle}px, ${Math.min(Math.max(top, 0), bottom - 26)}px)`;
      label.classList.toggle("on", editor.getSelectedAll().includes(part));
    }
  }
  requestAnimationFrame(draw);

  return (on) => {
    cover.hidden = !on;
    editor.Canvas.getDocument()?.documentElement.toggleAttribute("data-outlines", on);
  };
}
