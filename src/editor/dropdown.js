/**
 * Dropdowns that look like the rest of OSSite. The browser's own select stays where it is and
 * keeps the value, so everything that reads or sets it goes on working. Fonts are shown in their
 * own look.
 */
const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
const dressed = new WeakMap();
let count = 0;
let close = null; // The one that's open.
let follow = null;

function dress(select) {
  const before = dressed.get(select);
  if (before) {
    // GrapesJS can put a select somewhere else, and the rest has to come along.
    if (select.previousSibling !== before.button) select.before(before.button);
    if (select.nextSibling !== before.panel) select.after(before.panel);
    return;
  }
  select.dataset.dressed = "";
  const button = Object.assign(document.createElement("button"), { type: "button", className: "dropdown" });
  const text = document.createElement("span");
  button.append(text);
  button.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.500 5 5 5-5"/></svg>');
  const panel = Object.assign(document.createElement("div"), { className: "dropdown-list", id: `dropdown-${++count}`, popover: "manual" });
  panel.setAttribute("role", "listbox");
  button.setAttribute("role", "combobox");
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-controls", panel.id);
  button.setAttribute("aria-expanded", "false");
  dressed.set(select, { button, panel });
  select.before(button);
  select.after(panel);

  const isFont = (value) => /(?:serif|monospace)$/.test(value);
  const draw = () => {
    const chosen = select.selectedOptions[0];
    text.textContent = chosen ? chosen.textContent || " " : select.options.length ? "Not set" : " ";
    text.style.fontFamily = chosen && isFont(chosen.value) ? chosen.value : "";
    button.disabled = select.disabled;
    const label = select.getAttribute("aria-label") ?? [...(select.closest("label")?.childNodes ?? [])].find((one) => one.nodeType === 3 && one.data.trim())?.data.trim() ?? select.closest(".gjs-sm-property, .gjs-trt-trait")?.querySelector(".gjs-sm-label, .gjs-label")?.textContent.trim() ?? "";
    button.setAttribute("aria-label", `${label ? `${label}: ` : ""}${text.textContent}`);
  };
  // Forms are filled in from code, which tells nobody.
  Object.defineProperty(select, "value", { configurable: true, get: () => native.get.call(select), set(value) {
    native.set.call(select, value);
    draw();
  } });
  new MutationObserver(draw).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "selected"] });
  select.addEventListener("change", draw);

  let items = [];
  let at = -1;
  const point = (index) => {
    items[at]?.classList.remove("at");
    at = Math.min(items.length - 1, Math.max(0, index));
    items[at]?.classList.add("at");
    items[at]?.scrollIntoView({ block: "nearest" });
    if (items[at]) button.setAttribute("aria-activedescendant", items[at].id);
  };
  const shut = () => {
    if (close !== shut) return;
    close = null;
    follow = null;
    panel.hidePopover();
    button.setAttribute("aria-expanded", "false");
    button.removeAttribute("aria-activedescendant");
  };
  const choose = (option) => {
    shut();
    if (option.value === select.value) return;
    native.set.call(select, option.value);
    for (const kind of ["input", "change"]) select.dispatchEvent(new Event(kind, { bubbles: true }));
    draw();
  };
  const open = () => {
    close?.();
    const make = (option) => {
      const item = Object.assign(document.createElement("div"), { id: `${panel.id}-${items.length}`, textContent: option.textContent, onclick: () => choose(option) });
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(option.selected));
      if (isFont(option.value)) Object.assign(item.style, { fontFamily: option.value, fontSize: "1.1875rem" });
      item.onpointermove = () => point(items.indexOf(item));
      item.option = option;
      items.push(item);
      return item;
    };
    items = [];
    panel.replaceChildren(...[...select.children].flatMap((one) => {
      if (one.tagName !== "OPTGROUP") return make(one);
      return one.children.length ? [Object.assign(document.createElement("p"), { textContent: one.label }), ...[...one.children].map(make)] : [];
    }));
    panel.showPopover();
    close = shut;
    follow = settle;
    button.setAttribute("aria-expanded", "true");
    settle();
    at = -1;
    point(Math.max(0, items.findIndex((item) => item.option.selected)));
  };
  function settle() {
    const box = button.getBoundingClientRect();
    panel.style.minWidth = `${box.width}px`;
    const below = innerHeight - box.bottom - 16;
    const above = box.top - 16;
    const up = below < Math.min(panel.scrollHeight, 220) && above > below;
    panel.style.maxHeight = `${Math.min(up ? above : below, 380)}px`;
    panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8))}px`;
    panel.style.top = `${up ? box.top - panel.offsetHeight - 6 : box.bottom + 6}px`;
  }

  // A click inside a label would press the button once more.
  panel.addEventListener("click", (event) => event.preventDefault());
  button.addEventListener("click", () => (close === shut ? shut() : open()));
  button.addEventListener("blur", () => setTimeout(() => !panel.contains(document.activeElement) && shut()));
  panel.addEventListener("pointerdown", (event) => event.preventDefault()); // Keeps the focus on the button.
  let typed = "";
  let forget;
  button.addEventListener("keydown", (event) => {
    const { key } = event;
    const opened = close === shut;
    const letter = key.length === 1 && key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (!opened && !["ArrowDown", "ArrowUp"].includes(key) && !letter) return;
    if (key === "Tab") return shut();
    if (!letter && !["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "Escape"].includes(key)) return;
    event.preventDefault();
    event.stopPropagation(); // Escape would close the whole dialog.
    if (!opened) open();
    if (letter) {
      clearTimeout(forget);
      forget = setTimeout(() => (typed = ""), 700);
      typed += key.toLowerCase();
      const found = items.findIndex((item) => item.textContent.toLowerCase().startsWith(typed));
      if (found >= 0) point(found);
    } else if (key === "Escape") shut();
    else if (key === "Enter" || key === " ") choose(items[at].option);
    else if (opened) point({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[key]);
  });
  draw();
}

/** All dropdowns, also the ones that are made later. The small ones for units, such as px, stay as they are. */
export function setupDropdowns() {
  const all = () => document.querySelectorAll("select:not(.gjs-input-unit)").forEach(dress);
  all();
  new MutationObserver(all).observe(document.body, { childList: true, subtree: true });
  addEventListener("resize", () => follow?.());
  addEventListener("scroll", ({ target }) => target.classList?.contains("dropdown-list") || follow?.(), true);
}
