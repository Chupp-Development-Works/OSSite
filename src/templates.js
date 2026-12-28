import { projectsBlock } from "./editor/projects.js";

/** What a new page can start with. The looks come from the site's own styles.css. */
const section = (content, extra = "") => `<section class="section${extra}">\n<div class="wrap">${content}</div></section>`;
const card = (title, body) => `<div class="column card"><h3>${title}</h3><p>${body}</p></div>`;

export const templates = {
  blank: (title) => section(`<h1>${title}</h1>\n<p>Write something here, or add a block.</p>`),
  about: (title) => [
    section(`<h1>${title}</h1>\n<p class="lead">Say who you are and what you do, in a sentence or two.</p>`, " hero"),
    section('<div class="columns"><div class="column"><h2>How it started</h2><p>Tell the story behind it.</p></div><div class="column"><h2>What matters to you</h2><p>Say how you work, and why.</p></div></div>'),
  ].join("\n"),
  projects: (title) => section(`<h1>${title}</h1>\n<p class="lead">Say what you make, in a sentence or two.</p>\n<div class="spacer"></div>\n${projectsBlock}`),
  services: (title) => [
    section(`<h1>${title}</h1>\n<p class="lead">Say what people can get from you.</p>`, " hero"),
    section(`<div class="columns">${["First", "Second", "Third"].map((name) => card(`${name} service`, "Say what's in it, and what it costs.")).join("")}</div>`),
  ].join("\n"),
  questions: (title) => section(`<h1>${title}</h1>\n<h3>What's the first question people ask?</h3>\n<p>Answer it here.</p>\n<h3>What's the second one?</h3>\n<p>Answer it here.</p>\n<h3>And the third?</h3>\n<p>Answer it here.</p>`),
  contact: (title) => section(`<h1>${title}</h1>\n<p class="lead">Say when you answer, and what people should send you.</p>\n<div class="columns">${card("Email", '<a href="mailto:you@example.com">you@example.com</a>')}${card("Phone", '<a href="tel:+10000000000">Your number</a>')}${card("Address", "Your street and town")}</div>`),
};
