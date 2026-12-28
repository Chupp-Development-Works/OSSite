/** Your account at the bottom left, how people sign in, and new versions of OSSite. */
import { $, api, element, leave, list, notice, openForm } from "./common.js";

let before = async () => {};
/** @param {{ beforeSignOut?: () => Promise<void> }} options */
export async function setupAccount({ beforeSignOut } = {}) {
  before = beforeSignOut ?? before;
  me = await api("GET", "me");
  drawMe();
  lookForUpdates();
  setInterval(lookForUpdates, 6 * 3_600_000);
}

// Who's signed in

const WAYS = { access: "Cloudflare", google: "Google", discord: "Discord", password: "the password" };
const FACES = { access: "/sign-in/access.png", google: "/sign-in/google.svg", discord: "/sign-in/discord.svg" };
let me;
function drawMe() {
  const { person: { method, name }, version } = me;
  $("#me .face img").src = FACES[method] ?? "/editor/icon.svg";
  $("#me .who").textContent = name || (method === "none" ? "No sign-in" : "Account");
  $("#me .how").textContent = method === "none" ? "Anyone who can reach this address can edit your sites." : `Signed in with ${WAYS[method]}`;
  $("#me .full").textContent = name;
  $("#sign-out").hidden = method === "none";
  $("#version").textContent = `Version ${version}`;
}
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest("#me")) $("#me").open = false;
});
$("#me").ontoggle = () => {
  if ($("#me").open) $("#me .menu").scrollIntoView({ block: "nearest" });
};
$("#me").onkeydown = (event) => {
  if (event.key === "Escape") $("#me").open = false;
};
$("#sign-out").onclick = async () => {
  try {
    await before();
    const { to } = await api("DELETE", "session");
    leave(to);
  } catch (error) {
    notice(error.message);
  }
};

$("#open-sign-in").onclick = async () => {
  $("#me").open = false;
  const now = await api("GET", "sign-in").catch((error) => void notice(error.message));
  if (!now) return;
  const dialog = $("#dialog-sign-in");
  const field = dialog.querySelector("form").elements;
  const draw = () => {
    dialog.querySelector(".ways").hidden = field.open.checked;
    for (const way of ["access", "google", "discord", "password"]) dialog.querySelector(`[data-way=${way}] .set`).hidden = !field[`${way}On`].checked;
    $("#allow").hidden = !field.googleOn.checked && !field.discordOn.checked;
    const address = field.url.value.trim().replace(/\/+$/, "") || "https://site.example.com";
    for (const way of ["google", "discord"]) dialog.querySelector(`[data-way=${way}] .back`).textContent = `${/^https?:/.test(address) ? address : `https://${address}`}/sign-in/${way}/callback`;
  };
  dialog.querySelector("form").oninput = draw;
  const found = now.detected && !(now.methods.access && now.detected.aud === now.access.aud) ? now.detected : null;
  const box = dialog.querySelector(".found");
  box.hidden = !found;
  if (found) {
    box.querySelector("p").textContent = `This address is behind Cloudflare Access, for the team ${found.team}.`;
    box.querySelector("button").onclick = () => {
      Object.assign(field.team, { value: found.team });
      Object.assign(field.aud, { value: found.aud });
      field.accessOn.checked = true;
      field.open.checked = false;
      box.hidden = true;
      draw();
    };
  }
  for (const way of ["google", "discord"]) field[`${way}Secret`].placeholder = now[way].secret ? "Saved. Leave it empty to keep it." : "";
  openForm("#dialog-sign-in", {
    open: now.open, url: now.url || (location.protocol === "https:" ? location.origin : ""), allow: now.allow,
    accessOn: now.methods.access, team: now.access.team, aud: now.access.aud,
    googleOn: Boolean(now.google.id), googleId: now.google.id, googleSecret: "", discordOn: Boolean(now.discord.id), discordId: now.discord.id, discordSecret: "",
    passwordOn: now.methods.password, password: "",
  }, async (given) => {
    await api("PUT", "sign-in", {
      open: given.open, url: given.url, allow: given.allow,
      access: { on: given.accessOn, team: given.team, aud: given.aud }, google: { on: given.googleOn, id: given.googleId, secret: given.googleSecret },
      discord: { on: given.discordOn, id: given.discordId, secret: given.discordSecret }, password: { on: given.passwordOn, value: given.password },
    });
    me = await api("GET", "me");
    drawMe();
  });
  draw();
};

// New versions

let updates;

function drawUpdates() {
  const { version, latest, releases, checked, how, auto } = updates;
  const newer = latest !== version;
  $("#new-version").hidden = !newer;
  $("#new-version span").textContent = `Version ${latest} is out`;
  const dialog = $("#dialog-updates");
  dialog.querySelector(".state").textContent = newer ? `Version ${latest} is out. You have ${version}.` : checked ? `You have version ${version}, which is the newest.` : `You have version ${version}.`;
  const news = dialog.querySelector(".news");
  news.hidden = !newer;
  news.replaceChildren(...releases.flatMap((one) => [element("h3", `New in ${one.version}`), list(one.changes)]));
  const box = dialog.querySelector(".how");
  box.hidden = !newer;
  box.querySelector("p").textContent = how.stop ? "To update, stop OSSite with Ctrl+C. Then run this in its folder:" : how.folder ? "To update, run this on the machine that OSSite is on:" : "To update, run this in OSSite's folder, on the machine that it's on:";
  box.querySelector("code").textContent = how.commands;
  box.querySelector("button").textContent = "Copy";
  dialog.querySelector("[name=auto]").checked = auto;
}

function openUpdates() {
  drawUpdates();
  $("#dialog-updates .error").textContent = "";
  $("#me").open = false;
  $("#dialog-updates").showModal();
}
$("#new-version").onclick = openUpdates;
$("#check-updates").onclick = async () => {
  try {
    updates ??= await api("GET", "updates");
  } catch (error) {
    return notice(error.message);
  }
  openUpdates();
  const state = $("#dialog-updates .state");
  state.textContent = "Asking GitHub...";
  let problem = "";
  try {
    updates = await api("POST", "updates");
  } catch (error) {
    problem = error.message;
  }
  drawUpdates();
  // What an earlier check found may not be true any more.
  if (problem && updates.latest === updates.version) state.textContent = `You have version ${updates.version}.`;
  $("#dialog-updates .error").textContent = problem;
};
$("#dialog-updates [name=auto]").onchange = async ({ target }) => {
  try {
    updates = await api("PUT", "updates", { auto: target.checked });
    $("#dialog-updates .error").textContent = "";
  } catch (error) {
    $("#dialog-updates .error").textContent = error.message;
  }
};
$("#dialog-updates .how button").onclick = async ({ target }) => {
  const code = $("#dialog-updates .how code");
  try {
    await navigator.clipboard.writeText(code.textContent);
  } catch {
    // Browsers only have the clipboard on https and localhost. The old way needs a selection.
    getSelection().selectAllChildren(code);
    if (!document.execCommand("copy")) return void (target.textContent = "Press Ctrl+C");
  }
  target.textContent = "Copied";
};

/** The server asks GitHub once a day at most, however often this runs. It isn't worth a message when it fails. */
const lookForUpdates = () => api("GET", "updates").then((found) => {
  updates = found;
  if (!$("#dialog-updates").open) drawUpdates();
}, () => {});
