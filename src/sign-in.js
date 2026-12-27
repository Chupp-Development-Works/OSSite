import { escapeHtml } from "./links.js";

const PROBLEMS = {
  password: "That isn't the password.",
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

/** The page people see before the editor. It works without JavaScript. */
export function signInPage({ name, methods, url, problem }) {
  const message = PROBLEMS[problem];
  const others = [
    // Cloudflare asks people to sign in before they get here. Coming back to the right address does that.
    methods.access && url && button("access", "Cloudflare", `${url}/`),
    methods.google && button("google", "Google", "/sign-in/google"),
    methods.discord && button("discord", "Discord", "/sign-in/discord"),
  ].filter(Boolean);
  const onlyAccess = methods.access && !others.length && !methods.password;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Sign in - OSSite</title>
<link rel="icon" href="/sign-in/icon.svg">
<link rel="stylesheet" href="/sign-in/sign-in.css">
</head>
<body>
<main>
  <div class="box">
    <div class="brand"><img src="/sign-in/icon.svg" alt="" width="48" height="48"><span>OS<b>Site</b></span></div>
    <h1>Sign in</h1>
    <p class="to">to edit ${escapeHtml(name)}</p>
    ${message ? `<p class="problem" role="alert">${message}</p>` : ""}
    ${onlyAccess ? '<p class="problem">This address isn\'t behind Cloudflare Access. Open OSSite at the address you set up there.</p>' : ""}
    ${others.join("\n    ")}
    ${others.length && methods.password ? '<p class="or"><span>or</span></p>' : ""}
    ${methods.password ? `<form method="post" action="/sign-in">
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
      <button>Sign in</button>
    </form>` : ""}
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
