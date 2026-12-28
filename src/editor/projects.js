/** The list of projects. The page itself holds it, so what's here only writes and reads its HTML. */
const escape = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export const SHAPES = { cards: "projects", wide: "projects projects-wide", list: "projects projects-list" };

/** One or two letters for a project without a picture. */
const letters = (name) => (name.match(/[\p{L}\p{N}]+/gu) ?? ["?"]).slice(0, 2).map((word) => [...word][0].toUpperCase()).join("");

export function projectHtml({ name, text, link, code, picture, tags = [], status }, pictures = true) {
  const top = !pictures ? "" : picture ? `<img class="project-picture" src="${escape(picture)}" alt="">` : `<div class="project-cover">${escape(letters(name))}</div>`;
  const links = [link && `<a class="project-link" href="${escape(link)}">Open</a>`, code && `<a class="project-code" href="${escape(code)}">Code</a>`].filter(Boolean).join("");
  return `<article class="project">${top}<div class="project-body"><h3>${escape(name)}</h3>${status ? `<p class="project-status">${escape(status)}</p>` : ""}${text ? `<p class="project-text">${escape(text)}</p>` : ""}${tags.length ? `<ul class="project-tags">${tags.map((tag) => `<li>${escape(tag)}</li>`).join("")}</ul>` : ""}${links ? `<div class="project-links">${links}</div>` : ""}</div></article>`;
}

/** Reads a project from the page. */
export function readProject(element) {
  const text = (selector) => element.querySelector(selector)?.textContent.trim() ?? "";
  const from = (selector, name) => element.querySelector(selector)?.getAttribute(name) ?? "";
  return {
    name: text("h3"), text: text(".project-text"), status: text(".project-status"), link: from(".project-link", "href"), code: from(".project-code", "href"),
    picture: from(".project-picture", "src"), tags: [...element.querySelectorAll(".project-tags li")].map((one) => one.textContent.trim()).filter(Boolean),
  };
}

const examples = [["Your first project", "Say what it does, and who it's for.", "Live"], ["Your second project", "One or two sentences are enough.", ""], ["Your third project", "People can select it to see more.", ""]];
export const projectsBlock = `<div class="projects">${examples.map(([name, text, status]) => projectHtml({ name, text, status, link: "index.html", tags: ["What it's made with"] })).join("")}</div>`;
