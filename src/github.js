import { SiteError } from "./errors.js";

const API = "https://api.github.com";
const web = (address) => (/^https?:\/\/[^\s"<>]+$/i.test(address ?? "") ? address : "");

/** The public repositories of a person or an organization, newest first. It needs no sign-in. */
export async function githubProjects(given, api = API) {
  const name = String(given ?? "").trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0];
  if (!/^[a-z\d](?:-?[a-z\d]){0,38}$/i.test(name)) throw new SiteError("Type the name of a person or an organization on GitHub.");
  let response;
  try {
    response = await fetch(`${api}/users/${name}/repos?per_page=100&sort=pushed`, { headers: { accept: "application/vnd.github+json", "user-agent": "OSSite" }, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new SiteError("GitHub can't be reached. Check your internet connection.", 502, "github");
  }
  if (response.status === 404) throw new SiteError(`GitHub doesn't know anyone named ${name}.`, 404, "github");
  if (response.status === 403 || response.status === 429) throw new SiteError("GitHub is asked too often from here. Try again in an hour.", 502, "github");
  const list = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(list)) throw new SiteError(`GitHub answered with an error (${response.status}).`, 502, "github");
  return list.filter((one) => !one.fork && !one.private && one.name !== ".github").map((one) => ({
    name: String(one.name).slice(0, 120), text: String(one.description ?? "").slice(0, 600), link: web(one.homepage), code: web(one.html_url), picture: "",
    tags: [...new Set([one.language, ...(one.topics ?? [])].filter(Boolean).map(String))].slice(0, 5), status: one.archived ? "Archived" : "",
  }));
}
