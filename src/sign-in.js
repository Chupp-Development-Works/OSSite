import { escapeHtml } from "./links.js";

const PROBLEMS = {
  password: "That email address and password don't go together.",
  main_password: "That isn't the password.",
  short: "The password needs at least 12 characters.",
  not_same: "The two passwords aren't the same.",
  too_many: "Too many tries. Wait 15 minutes, then try again.",
  not_allowed: "That account isn't on the list of people who may sign in.",
  expired: "That took too long, or was started in another browser. Try again.",
  cancelled: "The sign-in was cancelled.",
  refused: "The sign-in was refused. Check the client ID, the client secret and the redirect address in OSSite's sign-in settings.",
  unreachable: "The sign-in service can't be reached. Try again in a moment.",
  off: "That way to sign in is switched off.",
};

const button = (name, label, href) =>
  `<a class="with" href="${escapeHtml(href)}"><span class="face ${name}"><img src="/sign-in/${name}.${name === "access" ? "png" : "svg"}" alt=""></span>Continue with ${label}</a>`;

const ways = (methods) => [methods.google && button("google", "Google", "/sign-in/google"), methods.discord && button("discord", "Discord", "/sign-in/discord")].filter(Boolean);
const or = '<p class="or"><span>or</span></p>';

/** The page people see before the editor. It works without JavaScript. */
export function signInPage({ methods, people = false, url, problem, email = "" }) {
  const others = [
    // Cloudflare asks people to sign in before they get here. Coming back to the right address does that.
    ...(methods.access && url ? [button("access", "Cloudflare", `${url}/`)] : []),
    ...ways(methods),
  ];
  const onlyAccess = methods.access && !others.length && !methods.password;
  return frame("Sign in", "to edit your websites", problem, `
    ${onlyAccess ? '<p class="problem">This address isn\'t behind Cloudflare Access. Open OSSite at the address you set up there.</p>' : ""}
    ${others.join("\n    ")}
    ${others.length && methods.password ? or : ""}
    ${methods.password ? `<form method="post" action="/sign-in">
      ${people ? `<label for="email">Email</label>
      <input id="email" name="email" type="email" autocomplete="username" value="${escapeHtml(email)}" aria-describedby="main" autofocus>
      <p class="hint" id="main">Leave this empty to use the main password.</p>` : ""}
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required${people ? "" : " autofocus"}>
      <button>Sign in</button>
    </form>` : ""}`);
}

/** Where an invitation leads. Without a person, it's used up, too old or taken back. */
export function invitePage({ person, methods, password, problem }) {
  if (!person) return frame("This invitation doesn't work", "It was used already, or it's older than a week. Ask for a new one.", "", '\n    <a class="with" href="/">Go to sign-in</a>');
  const others = ways(methods);
  return frame("You're invited", `to edit websites, as ${person.email}`, problem, `
    ${others.join("\n    ")}
    ${others.length && password ? or : ""}
    ${password ? `<form method="post">
      <input name="email" type="email" autocomplete="username" value="${escapeHtml(person.email)}" readonly hidden>
      <label for="password">Choose a password</label>
      <input id="password" name="password" type="password" autocomplete="new-password" minlength="12" required aria-describedby="rule" autofocus>
      <p class="hint" id="rule">At least 12 characters.</p>
      <label for="again">The same password again</label>
      <input id="again" name="again" type="password" autocomplete="new-password" minlength="12" required>
      <button>Start</button>
    </form>` : ""}`);
}

function frame(title, about, problem, content) {
  const message = PROBLEMS[problem];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} - OSSite</title>
<link rel="icon" href="/sign-in/icon.svg">
<link rel="stylesheet" href="/sign-in/sign-in.css">
</head>
<body>
<main>
  <div class="box">
    <div class="brand"><img src="/sign-in/icon.svg" alt="" width="48" height="48"><span>OS<b>Site</b></span></div>
    <h1>${title}</h1>
    <p class="to">${escapeHtml(about)}</p>
    ${message ? `<p class="problem" role="alert">${message}</p>` : ""}${content}
  </div>
</main>
<div class="art" aria-hidden="true"><div class="window">
  <div class="dots"><i></i><i></i><i></i></div>
  <div class="row"><b></b><span></span><span></span></div>
  <div class="big"><b></b><span></span><em></em></div>
  <div class="three"><div></div><div class="held"></div><div></div></div>
</div></div>
</body>
</html>
`;
}
