import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Auth, MIN_PASSWORD } from "./auth.js";
import { SiteError } from "./errors.js";
import { createApp } from "./server.js";
import { Sites } from "./sites.js";
import { Site } from "./store.js";

const env = (name) => (process.env[name] ?? "").trim();
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const bind = env("OSSITE_BIND") || "127.0.0.1";
const port = Number(env("OSSITE_PORT") || 4400);
const hosts = env("OSSITE_HOSTS").split(",").map((host) => host.trim()).filter(Boolean);
const password = env("OSSITE_PASSWORD");
const local = ["127.0.0.1", "localhost", "::1"].includes(bind);

if (!Number.isInteger(port) || port < 1 || port > 65535) stop("OSSITE_PORT has to be a number from 1 to 65535.");
if (password && password.length < MIN_PASSWORD) stop(`OSSITE_PASSWORD needs at least ${MIN_PASSWORD} characters.`);

const data = resolve(env("OSSITE_DATA") || fileURLToPath(new URL("../data", import.meta.url)));
// Sign-in that was set up in the editor counts too, and so does switching it off there.
const auth = new Auth({ password, folder: data });
if (!auth.required() && !auth.config.open && (hosts.length || (!local && env("OSSITE_NO_PASSWORD") !== "1"))) {
  stop(`Other machines could open OSSite this way, so set OSSITE_PASSWORD first. It needs at least ${MIN_PASSWORD} characters.`);
}

// Before 0.11 there was one site, in this folder. It stays there, and is listed with the others.
const first = resolve(process.argv[2] || env("OSSITE_SITE") || "site");
const sites = new Sites({ folder: env("OSSITE_SITES") || "sites", first });
try {
  if (process.argv[2]) new Site(first); // Someone asked for this one, so it's made if it isn't there.
} catch (error) {
  if (error instanceof SiteError) stop(error.message);
  throw error;
}

const app = createApp({
  sites, hosts, password, data,
  cloudflare: { accountId: env("CLOUDFLARE_ACCOUNT_ID"), token: env("CLOUDFLARE_API_TOKEN") },
  install: { docker: env("OSSITE_DOCKER") === "1", folder: env("OSSITE_FOLDER") },
});
app.on("error", (error) => {
  if (error.code === "EADDRINUSE") stop(`Port ${port} is in use. Close the other program, or set OSSITE_PORT to another number.`);
  throw error;
});
app.listen(port, bind, () => {
  console.log(`OSSite is open at http://localhost:${port}\nYour sites are in ${sites.folder}\nPress Ctrl+C to stop.`);
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
