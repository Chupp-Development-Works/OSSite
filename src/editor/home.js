/** The first page: every site on this machine, and the brands they can share. */
import { setupAccount } from "./account.js";
import { $, api, ask, element, leave, notice, openForm } from "./common.js";
import { setupDropdowns } from "./dropdown.js";

let home = { sites: [], deleted: [], brands: [] };
const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const address = (site) => `/sites/${site.id}/`;
const icon = (path) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${path}"/></svg>`;
const ICONS = {
  all: "M3 3.500h6v6H3zM11.500 3.500h5.500v6h-5.500zM3 12h6v4.500H3zM11.500 12h5.500v4.500h-5.500z",
  group: "M10 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 16.500c.5-3 3-4.500 6-4.500s5.500 1.500 6 4.500",
  brands: "M10 2.500a7.500 7.500 0 1 0 0 15c1.400 0 1.800-.9 1.400-1.900-.5-1.300.2-2.600 1.700-2.600h1.900a2.500 2.500 0 0 0 2.500-2.500c0-4.500-3.400-8-7.500-8zM6.500 10h.01M8.500 6.500h.01M12.500 6.500h.01",
  deleted: "M4 6h12M8 6V3.500h4V6M5.500 6l.7 10.500h7.600L14.500 6",
};

/** Which list is shown is in the address, so the browser's back button works. */
function where() {
  const [kind, ...name] = decodeURIComponent(location.hash.slice(1)).split("=");
  const group = name.join("=");
  if (kind === "brands") return { kind };
  if (kind === "deleted" && home.deleted.length) return { kind };
  if (kind === "group" && home.sites.some((site) => site.group === group)) return { kind, group };
  return { kind: "all" };
}

/** Does something, and shows what came of it. */
const run = (task) => async () => {
  for (const menu of document.querySelectorAll(".more-menu[open]")) menu.open = false;
  try {
    const answer = await task();
    if (answer?.sites) home = answer;
    notice();
    draw();
  } catch (error) {
    notice(error.message);
  }
};

const button = (text, onclick, className = "") => element("button", text, { type: "button", onclick, className });

function menuOf(name, items) {
  const menu = element("details", "", { className: "more-menu" });
  const summary = element("summary");
  summary.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.500 10h.01M10 10h.01M15.500 10h.01"/></svg>';
  summary.setAttribute("aria-label", `More for ${name}`);
  const box = element("div");
  box.append(...items);
  menu.append(summary, box);
  return menu;
}

function settings(site) {
  openForm("#dialog-site", { name: site.name, group: site.group }, (given) => api("PATCH", `sites/${site.id}`, given), (answer) => {
    home = answer;
    draw();
  });
}

const remove = (site) => run(async () => {
  const message = ["It goes to Deleted, and you can put it back from there."];
  if (site.published && !site.offline) message.push("What's on the internet stays there. To take that down first, open the site and choose Take it offline, under Publish.");
  if (await ask({ title: `Delete ${site.name}?`, message, yes: "Delete site", cancel: true, danger: true })) return api("DELETE", `sites/${site.id}`);
});

function siteCard(site) {
  const card = element("li", "", { className: "card" });
  const text = element("div", "", { className: "text" });
  if (site.problem) {
    const look = element("div", "", { className: "look" });
    look.append(element("p", site.problem));
    text.append(element("strong", site.name));
    card.append(look, text, menuOf(site.name, [button("Delete", remove(site), "danger")]));
    return card;
  }
  const look = element("a", "", { className: "look", href: address(site), tabIndex: -1 });
  look.setAttribute("aria-hidden", "true");
  look.append(element("iframe", "", { src: `${address(site)}look/?${Math.round(site.edited)}`, loading: "lazy", tabIndex: -1, title: "" }));
  look.firstChild.setAttribute("sandbox", "allow-same-origin");
  text.append(element("a", site.name, { href: address(site) }));
  const state = site.offline ? "Offline" : site.url ? "" : site.published ? "Published" : "Not published yet";
  const line = element("small", [`${site.pages} ${site.pages === 1 ? "page" : "pages"}`, `changed ${day.format(site.edited)}`].join(", "));
  text.append(line, ...(state ? [element("small", state)] : []));
  if (site.url && !site.offline) text.append(element("a", site.url.replace("https://", ""), { href: site.url, target: "_blank", rel: "noopener", className: "live" }));
  card.append(look, text, menuOf(site.name, [
    button("Settings", run(() => settings(site))),
    button("Make a copy", run(() => api("POST", `copies/${site.id}`))),
    button("Delete", remove(site), "danger"),
  ]));
  return card;
}

function brandCard(brand) {
  const card = element("li", "", { className: "card" });
  const look = element("div", "", { className: "look brand-look" });
  look.style.cssText = `background:${brand.colors.background};color:${brand.colors.text}`;
  look.append(brand.logo ? element("img", "", { src: `/brands/${brand.id}/${brand.logo}`, alt: "" }) : element("strong", brand.name));
  if (!brand.logo) look.firstChild.style.fontFamily = brand.headings || brand.font;
  const dots = element("span", "", { className: "dots" });
  dots.append(...["text", "button", "link", "second"].map((role) => Object.assign(element("i"), { style: `background:${brand.colors[role]}` })));
  look.append(dots);
  const text = element("div", "", { className: "text" });
  text.append(element("strong", brand.name));
  card.append(look, text, menuOf(brand.name, [button("Delete", run(async () => {
    if (await ask({ title: `Delete the brand ${brand.name}?`, message: ["Sites that use it keep their look. This can't be undone."], yes: "Delete brand", cancel: true, danger: true })) return api("DELETE", `brands/${brand.id}`);
  }), "danger")]));
  return card;
}

function deletedCard(site) {
  const card = element("li", "", { className: "card gone" });
  const text = element("div", "", { className: "text" });
  text.append(element("strong", site.name));
  card.append(text, button("Put it back", run(() => api("POST", `deleted/${site.id}`))), button("Delete for good", run(async () => {
    if (await ask({ title: `Delete ${site.name} for good?`, message: ["Its pages, pictures and settings are gone after this. It can't be undone."], yes: "Delete for good", cancel: true, danger: true })) return api("DELETE", `deleted/${site.id}`);
  }), "quiet danger"));
  return card;
}

function draw() {
  const { kind, group } = where();
  const groups = [...new Set(home.sites.map((site) => site.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $("#group-names").replaceChildren(...groups.map((name) => element("option", "", { value: name })));
  const link = (href, path, text, count, now) => {
    const one = element("a", "", { href });
    one.innerHTML = icon(path);
    one.append(element("span", text), ...(count ? [element("small", String(count))] : []));
    if (now) one.setAttribute("aria-current", "page");
    return one;
  };
  $("#places").replaceChildren(
    link("#", ICONS.all, "All sites", home.sites.length, kind === "all"),
    ...groups.map((name) => link(`#group=${encodeURIComponent(name)}`, ICONS.group, name, home.sites.filter((site) => site.group === name).length, group === name)),
    link("#brands", ICONS.brands, "Brands", home.brands.length, kind === "brands"),
    ...(home.deleted.length ? [link("#deleted", ICONS.deleted, "Deleted", home.deleted.length, kind === "deleted")] : []),
  );
  $("#place").textContent = { all: "Your sites", brands: "Brands", deleted: "Deleted" }[kind] ?? group;
  $("#note").textContent = kind === "brands" && home.brands.length ? "To use one, open a site and choose it under Branding. To change one, save it there again under the same name." : "";
  const cards = kind === "brands" ? home.brands.map(brandCard) : kind === "deleted" ? home.deleted.map(deletedCard) : home.sites.filter((site) => kind === "all" || site.group === group).map(siteCard);
  $("#cards").replaceChildren(...cards);
  $("#cards").classList.toggle("rows", kind === "deleted");
  const nothing = $("#nothing");
  nothing.hidden = cards.length > 0;
  nothing.querySelector("h2").textContent = kind === "brands" ? "No brands yet" : "No sites yet";
  nothing.querySelector("p").textContent = kind === "brands" ? "A brand is a logo with its colors, fonts and sizes. To make one, open a site, go to Branding and select Save as a brand." : "Each site has its own pages, look and web address.";
  nothing.querySelector("button").hidden = kind === "brands";
  fit();
}

/** The small pictures are the real home pages, as wide as a desktop shows them. */
const WIDE = 1280;
function fit() {
  const width = $(".look")?.clientWidth;
  if (width) $("#cards").style.setProperty("--shrink", width / WIDE);
}
new ResizeObserver(fit).observe($("#cards"));

function newSite() {
  const { group = "" } = where();
  $("#new-brand").hidden = !home.brands.length;
  $("#dialog-new select").replaceChildren(element("option", "None", { value: "" }), ...home.brands.map((one) => element("option", one.name, { value: one.id })));
  openForm("#dialog-new", { name: "", group, brand: "" }, async ({ name, group: theirs, brand }) => ({ brand, ...(await api("POST", "sites", { name, group: theirs })) }), ({ id, brand }) => leave(`/sites/${id}/${brand ? `?brand=${brand}` : ""}`));
}
$("#new-site").onclick = newSite;
$("#nothing button").onclick = newSite;

addEventListener("hashchange", draw);
document.addEventListener("pointerdown", ({ target }) => {
  for (const menu of document.querySelectorAll(".more-menu[open]")) if (!menu.contains(target)) menu.open = false;
});
document.addEventListener("keydown", ({ key }) => {
  if (key === "Escape") for (const menu of document.querySelectorAll(".more-menu[open]")) menu.open = false;
});

const load = run(() => api("GET", "home"));
// Another tab may have changed a site in the meantime.
addEventListener("focus", () => {
  if (!document.querySelector("dialog[open], .more-menu[open]")) api("GET", "home").then((next) => {
    if (JSON.stringify(next) === JSON.stringify(home)) return;
    home = next;
    draw();
  }, () => {});
});
setupDropdowns();
await load();
setupAccount().catch((error) => notice(error.message));
