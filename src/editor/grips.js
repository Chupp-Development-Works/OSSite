/**
 * Handles on the page, for changing a size by dragging. Sizes go in steps, so things keep lining
 * up without anyone having to aim. What's dragged on a wide screen gets a fitting size on phones.
 */
const PHONE = "(max-width: 600px)";
const near = (value, step) => Math.round(value / step) * step;
const between = (value, low, high) => Math.min(high, Math.max(low, value));

const SIZES = [14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 56, 64, 72, 84, 96, 120];
export const TEXTS = "h1, h2, h3, h4, h5, h6, p, a, li, ul, ol, blockquote, summary, span, strong, em, small";

/** Big text gets smaller on phones, and small text stays as it is. */
const onPhone = (size) => (size <= 28 ? size : Math.round(28 + (size - 28) * 0.3));

export function setupGrips({ editor, frame, changed }) {
  /** Styles for one thing only. Without a screen, they're for the one that's shown. */
  function give(component, style, screen) {
    const options = screen === undefined ? {} : { mediaText: screen };
    const id = component.getId();
    const rule = editor.Css.getIdRule(id, options) ?? editor.Css.setIdRule(id, {}, options);
    rule.addStyle(style);
  }
  const wide = () => !editor.Devices.getSelected()?.getWidthMedia();

  // What can be dragged, and what that does

  const inner = (element) => {
    const { paddingLeft, paddingRight } = getComputedStyle(element);
    return element.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
  };

  /** Moves the edge between two columns. The others keep their width. */
  function column(component, element) {
    const row = component.parent();
    const all = row.components().models.filter((one) => one.getEl()?.nodeType === 1);
    const at = all.indexOf(component);
    const next = all[at + 1];
    if (!next) return null;
    // Columns that don't fit side by side are on a second row. Dragging puts them all on one, so
    // it starts from an equal share for each.
    const wrapped = all.some((one) => one.getEl().offsetTop !== element.offsetTop);
    const share = (inner(row.getEl()) - (parseFloat(getComputedStyle(row.getEl()).columnGap) || 0) * (all.length - 1)) / all.length;
    const widths = all.map((one) => (wrapped ? share : one.getEl().offsetWidth));
    const both = widths[at] + widths[at + 1];
    const step = inner(row.getEl()) / 12;
    const LEAST = 120;
    if (both < LEAST * 2) return null;
    return (dx) => {
      const width = between(near(widths[at] + dx, step), LEAST, both - LEAST);
      widths.with(at, width).with(at + 1, both - width).forEach((one, i) => {
        give(all[i], { "flex-grow": Math.max(0.01, (one - LEAST) / 100).toFixed(2), "flex-shrink": "1", "flex-basis": `${LEAST}px` });
        if (wide()) give(all[i], { "flex-basis": "100%" }, PHONE);
      });
      return `${Math.round((width / both) * 100)}% and ${Math.round((1 - width / both) * 100)}%`;
    };
  }

  function width(component, element) {
    const room = inner(element.parentElement);
    const from = element.offsetWidth;
    return (dx) => {
      const share = between(near(((from + dx) / room) * 100, 5), 10, 100);
      give(component, { width: `${share}%`, "max-width": "none" });
      if (wide()) give(component, { width: `${between(share * 1.5, 50, 100)}%` }, PHONE);
      return `${share}% wide`;
    };
  }

  function height(component, element, name, least) {
    const from = element.offsetHeight;
    return (_, dy) => {
      const size = Math.max(least, near(from + dy, 8));
      give(component, { [name]: `${size}px` });
      return `${size} high`;
    };
  }

  /** A section grows on both sides of what's in it. */
  function room(component, element) {
    const style = getComputedStyle(element);
    const from = (parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)) / 2;
    return (_, dy) => {
      const size = between(near(from + dy / 2, 8), 0, 400);
      give(component, { "padding-top": `${size}px`, "padding-bottom": `${size}px` });
      if (wide()) give(component, { "padding-top": `${near(size * 0.6, 4)}px`, "padding-bottom": `${near(size * 0.6, 4)}px` }, PHONE);
      return size ? `${size} of room` : "No room";
    };
  }

  function logo(component, element) {
    const from = element.offsetHeight;
    return (dx, dy) => {
      const size = between(near(from + Math.max(dx, dy), 4), 16, 200);
      give(component, { height: `${size}px`, width: "auto" });
      return `${size} high`;
    };
  }

  const boxHeight = (component, element) => height(component, element, "min-height", 40);

  function gripsFor(component) {
    const element = component?.getEl();
    if (!element?.matches || !element.isConnected) return {};
    if (element.matches(".site-logo")) return { corner: logo };
    if (element.matches("img, iframe, video")) return { right: width };
    // One that's above the next, as on phones, has no edge to share.
    if (element.matches(".columns > :not(:last-child)")) return { ...(element.nextElementSibling.offsetTop === element.offsetTop && { right: column }), ...(element.matches(".card") && { bottom: boxHeight }) };
    if (element.matches(".spacer")) return { bottom: (it, el) => height(it, el, "height", 8) };
    if (element.matches("section, header, footer")) return { bottom: room };
    if (element.matches(".columns > .card, .tile, .plan, .project")) return { bottom: boxHeight };
    if (element.matches(".card")) return { bottom: boxHeight, right: width };
    return {};
  }

  // The handles. They lie over the page, and follow what's selected.

  const cover = document.createElement("div");
  cover.id = "grips";
  const label = Object.assign(document.createElement("output"), { hidden: true });
  const grips = Object.fromEntries(["right", "bottom", "corner"].map((side) => [side, Object.assign(document.createElement("div"), { className: `grip ${side}`, title: "Drag to change the size" })]));
  cover.append(...Object.values(grips), label);
  frame.append(cover);
  let holding = false;

  function place() {
    requestAnimationFrame(place);
    const component = editor.getSelected();
    const element = component?.getEl();
    const page = editor.Canvas.getFrameEl();
    if (!element?.getBoundingClientRect || !page) return void (cover.hidden = true);
    const can = holding ? null : gripsFor(component);
    const area = frame.getBoundingClientRect();
    const outer = page.getBoundingClientRect();
    const zoom = outer.width / page.offsetWidth || 1;
    const box = element.getBoundingClientRect();
    const right = outer.left - area.left + box.right * zoom;
    const bottom = outer.top - area.top + box.bottom * zoom;
    const top = outer.top - area.top + box.top * zoom;
    const left = outer.left - area.left + box.left * zoom;
    const middle = (low, high, end) => (Math.max(low, 0) + Math.min(high, end)) / 2;
    cover.hidden = bottom < 0 || top > area.height;
    const at = { right: [Math.min(right, area.width - 10), middle(top, bottom, area.height)], bottom: [middle(left, right, area.width), Math.min(bottom, area.height - 10)], corner: [right, bottom] };
    for (const [side, grip] of Object.entries(grips)) {
      if (can) grip.hidden = !can[side];
      grip.style.transform = `translate(${at[side][0]}px, ${at[side][1]}px) translate(-50%, -50%)`;
    }
    label.style.transform = `translate(${between(right, 90, area.width - 90)}px, ${between(bottom + 30, 20, area.height - 20)}px) translate(-50%, -50%)`;
  }
  requestAnimationFrame(place);

  for (const [side, grip] of Object.entries(grips)) {
    grip.addEventListener("pointerdown", (event) => {
      const component = editor.getSelected();
      const change = gripsFor(component)[side]?.(component, component.getEl());
      if (!change || event.button) return;
      event.preventDefault();
      grip.setPointerCapture(event.pointerId);
      holding = true;
      cover.classList.add("holding");
      const from = [event.clientX, event.clientY];
      let shown = "";
      const move = ({ clientX, clientY }) => {
        shown = change(clientX - from[0], clientY - from[1]);
        label.textContent = shown;
        label.hidden = false;
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("lostpointercapture", () => {
        grip.removeEventListener("pointermove", move);
        holding = false;
        label.hidden = true;
        cover.classList.remove("holding");
        if (shown) changed();
      }, { once: true });
    });
  }

  /** One step bigger or smaller, for text. A button grows with its words. */
  function resizeText(component, step) {
    const element = component.getEl();
    const now = parseFloat(getComputedStyle(element).fontSize);
    const size = step > 0 ? SIZES.find((one) => one > now + 0.5) : SIZES.findLast((one) => one < now - 0.5);
    if (!size) return;
    const button = element.matches(".button, .button-plain, .button-white") ? { "padding-top": "0.65em", "padding-bottom": "0.65em", "padding-left": "1.35em", "padding-right": "1.35em" } : {};
    give(component, { "font-size": `${size}px`, ...button });
    if (wide()) give(component, { "font-size": `${onPhone(size)}px` }, PHONE);
    changed();
  }
  return { resizeText };
}
