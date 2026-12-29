/** What the list of sites and the editor share: talking to the server, notices and dialogs. */
export const $ = (selector) => document.querySelector(selector);
const token = $('meta[name="ossite-page"]').content;

export class ApiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

export async function api(method, path, body) {
  const raw = body instanceof Blob;
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: { "x-ossite-page": token, ...(body && !raw && { "content-type": "application/json" }) },
      body: raw ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("OSSite isn't running any more. Start it again in the terminal.", "offline");
  }
  const answer = await response.json().catch(() => ({}));
  if (answer.code === "signed_out") notice("You're signed out.", { label: "Sign in", run: () => leave("/sign-in") });
  if (!response.ok) throw new ApiError(answer.error ?? `OSSite answered with an error (${response.status}).`, answer.code);
  return answer;
}

export const element = (tag, text, attributes = {}) => {
  const node = Object.assign(document.createElement(tag), attributes);
  if (text) node.textContent = text;
  return node;
};

/** Whether the page is being left on purpose, so that nothing has to ask first. */
export let leaving = false;
export function leave(address) {
  leaving = true;
  location.assign(address);
  if (address === location.href) location.reload();
}

// Someone came back with the browser's own button.
addEventListener("pageshow", () => (leaving = false));

// Notices and dialogs

export function notice(message, action) {
  const box = $("#notice");
  box.hidden = !message;
  box.firstElementChild.textContent = message ?? "";
  const button = box.lastElementChild;
  button.hidden = !action;
  button.textContent = action?.label ?? "";
  button.onclick = action?.run ?? null;
}

for (const button of document.querySelectorAll("[data-close]")) button.onclick = () => button.closest("dialog").close();

/** Opens a form. submit() gets its values, and an error keeps the form open. after() runs once it's closed. */
export function openForm(id, values, submit, after) {
  const dialog = $(id);
  const form = dialog.querySelector("form");
  const error = form.querySelector(".error");
  for (const [name, value] of Object.entries(values)) {
    const field = form.elements[name];
    if (field.type === "checkbox") field.checked = value;
    else field.value = value;
  }
  if (error) error.textContent = "";
  form.onsubmit = async (event) => {
    event.preventDefault();
    const given = {};
    for (const field of form.elements) if (field.name) given[field.name] = field.type === "checkbox" ? field.checked : field.value;
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      const result = await submit(given);
      dialog.close();
      after?.(result);
    } catch (problem) {
      if (!error) throw problem;
      error.textContent = problem.message;
    } finally {
      if (button) button.disabled = false;
    }
  };
  dialog.showModal();
}

/** Asks a question, or just tells something when there's no choice to make. */
export function ask({ title, message = [], yes = "Close", cancel = false, danger = false }) {
  const dialog = $("#dialog-ask");
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector(".message").replaceChildren(...message.map((part) => (typeof part === "string" ? element("p", part) : part)));
  const button = dialog.querySelector("[value=yes]");
  button.textContent = yes;
  button.classList.toggle("danger", danger);
  dialog.querySelector("[data-close]").hidden = !cancel;
  dialog.returnValue = "";
  dialog.querySelector("form").onsubmit = null;
  dialog.showModal();
  return new Promise((done) => dialog.addEventListener("close", () => done(dialog.returnValue === "yes"), { once: true }));
}

export const list = (items) => {
  const ul = element("ul");
  ul.append(...items.map((item) => element("li", item)));
  return ul;
};

// The three dots, with a small menu behind them

export const button = (text, onclick, className = "") => element("button", text, { type: "button", onclick, className });

export function menuOf(name, items) {
  const menu = element("details", "", { className: "more-menu" });
  const summary = element("summary");
  summary.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.500 10h.01M10 10h.01M15.500 10h.01"/></svg>';
  summary.setAttribute("aria-label", `More for ${name}`);
  const box = element("div");
  box.append(...items);
  menu.append(summary, box);
  return menu;
}

export function closeMenus(except) {
  for (const menu of document.querySelectorAll(".more-menu[open]")) if (!menu.contains(except ?? null)) menu.open = false;
}
document.addEventListener("pointerdown", ({ target }) => closeMenus(target));
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !document.querySelector(".more-menu[open]")) return;
  // Or a window that the menu is in would close too.
  event.preventDefault();
  closeMenus();
}, true);
