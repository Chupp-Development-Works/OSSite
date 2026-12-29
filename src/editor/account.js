/** Your account at the bottom left, how people sign in, and new versions of OSSite. */
import { $, api, ask, element, leave, list, notice, openForm } from "./common.js";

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
  const { person: { method, name }, version, manages } = me;
  $("#open-sign-in").hidden = $("#open-people").hidden = !manages;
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
    $("#allow p").textContent = now.people ? `Google and Discord only let in the people you've added. That's ${now.people} now.` : "Google and Discord only let in the people you've added. Nobody is yet, so start with yourself.";
    const address = field.url.value.trim().replace(/\/+$/, "") || "https://site.example.com";
    for (const way of ["google", "discord"]) dialog.querySelector(`[data-way=${way}] .back`).textContent = `${/^https?:/.test(address) ? address : `https://${address}`}/sign-in/${way}/callback`;
  };
  dialog.querySelector("form").oninput = draw;
  for (const box of dialog.querySelectorAll(".copy")) {
    const button = box.querySelector("button");
    button.textContent = "Copy";
    button.onclick = copyFrom(box.querySelector("code"), button);
  }
  $("#allow button").onclick = () => openPeople((count) => {
    now.people = count;
    draw();
  });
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
    open: now.open, url: now.url || (location.protocol === "https:" ? location.origin : ""),
    accessOn: now.methods.access, team: now.access.team, aud: now.access.aud,
    googleOn: Boolean(now.google.id), googleId: now.google.id, googleSecret: "", discordOn: Boolean(now.discord.id), discordId: now.discord.id, discordSecret: "",
    passwordOn: now.methods.password, password: "",
  }, async (given) => {
    await api("PUT", "sign-in", {
      open: given.open, url: given.url,
      access: { on: given.accessOn, team: given.team, aud: given.aud }, google: { on: given.googleOn, id: given.googleId, secret: given.googleSecret },
      discord: { on: given.discordOn, id: given.discordId, secret: given.discordSecret }, password: { on: given.passwordOn, value: given.password },
    });
    me = await api("GET", "me");
    drawMe();
  });
  draw();
};

// The people who may sign in

function copyFrom(code, button) {
  return async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
    } catch {
      // Browsers only have the clipboard on https and localhost. The old way needs a selection.
      getSelection().selectAllChildren(code);
      if (!document.execCommand("copy")) return void (button.textContent = "Press Ctrl+C");
    }
    button.textContent = "Copied";
  };
}

/** @param {(count: number) => void} [changed] */
async function openPeople(changed) {
  $("#me").open = false;
  const dialog = $("#dialog-people");
  const error = dialog.querySelector(".error");
  const invitation = dialog.querySelector(".invitation");
  const { email, manages } = dialog.querySelector("form").elements;
  const until = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
  const run = (task) => async () => {
    error.textContent = "";
    try {
      const answer = await task();
      if (answer) draw(answer);
    } catch (problem) {
      error.textContent = problem.message;
    }
  };
  const draw = ({ people, invites, required, access, url, invite, email: who }) => {
    dialog.querySelector(".advice").textContent = !required ? "Nobody has to sign in right now, so everyone who can open this address gets in. Change that in Sign-in settings to invite people."
      : invites ? "" : "People only sign in with Cloudflare now, so add them to your Access policy there. On this list, you can choose what they may do.";
    $("#people").replaceChildren(...people.map((one) => {
      const row = element("li");
      const words = element("span");
      words.append(element("strong", one.email), element("small", one.you ? "You" : one.invited ? `Invited, until ${until.format(one.invited)}` : one.password ? "Has a password" : invites ? "No password yet" : ""));
      const may = element("select", "", { disabled: one.you });
      may.setAttribute("aria-label", `What ${one.email} can do`);
      may.append(element("option", "Edit sites", { value: "" }), element("option", "Manage everything", { value: "yes" }));
      may.value = one.manages ? "yes" : "";
      may.onchange = run(() => api("PATCH", `people/${encodeURIComponent(one.email)}`, { manages: may.value === "yes" }));
      const link = element("button", one.password ? "Reset password" : "Invite link", { type: "button", hidden: !invites || one.you, onclick: run(() => api("POST", `invites/${encodeURIComponent(one.email)}`)) });
      const remove = element("button", "Remove", { type: "button", className: "quiet danger", hidden: one.you, onclick: run(async () => {
        if (await ask({ title: `Remove ${one.email}?`, message: ["They're signed out right away. If your address is behind Cloudflare Access, take them out of your policy there too."], yes: "Remove", cancel: true, danger: true })) return api("DELETE", `people/${encodeURIComponent(one.email)}`);
      }) });
      row.append(words, may, link, remove);
      return row;
    }));
    invitation.hidden = !invite;
    if (invite) {
      invitation.querySelector("p").textContent = `Send this link to ${who}. It works once, for a week, and whoever has it can get in as them.${access ? " If this address is behind Cloudflare Access, add them to your policy there too, or they won't get as far as this link." : ""}`;
      invitation.querySelector("code").textContent = `${url || location.origin}/invite/${invite}`;
      const button = invitation.querySelector("button");
      button.textContent = "Copy the link";
      button.onclick = copyFrom(invitation.querySelector("code"), button);
      invitation.scrollIntoView({ block: "nearest" });
    }
    changed?.(people.length);
  };
  error.textContent = "";
  email.value = "";
  manages.value = "";
  $("#add-person").onclick = run(async () => {
    const answer = await api("POST", "people", { email: email.value, manages: manages.value === "yes" });
    email.value = "";
    manages.value = "";
    return answer;
  });
  email.onkeydown = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    $("#add-person").click();
  };
  try {
    draw(await api("GET", "people"));
  } catch (problem) {
    return notice(problem.message);
  }
  dialog.showModal();
}
$("#open-people").onclick = () => openPeople();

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
$("#dialog-updates .how button").onclick = ({ target }) => copyFrom($("#dialog-updates .how code"), target)();

/** The server asks GitHub once a day at most, however often this runs. It isn't worth a message when it fails. */
const lookForUpdates = () => api("GET", "updates").then((found) => {
  updates = found;
  if (!$("#dialog-updates").open) drawUpdates();
}, () => {});
