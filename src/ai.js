import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SiteError } from "./errors.js";
import { instructions, request } from "./ai-prompt.js";

const ADDRESSES = { claude: "https://api.anthropic.com/v1", openai: "https://api.openai.com/v1" };
const NAMES = { claude: "Claude", openai: "OpenAI", other: "The AI" };
/** Kinds of OpenAI models that don't write text. */
const OTHER_USE = /audio|realtime|image|tts|transcribe|search|instruct|embedding|moderation|whisper|dall-e|sora/;
/** Enough for a site of several pages. A model that can write less gets its own limit. */
const MOST = 64_000;

/**
 * The AI that builds pages, on your own account. It's connected in the editor, and the key is kept
 * in a file outside the site's folder. The browser never gets it.
 */
export class Assistant {
  constructor({ folder = "", addresses = {} } = {}) {
    this.folder = folder;
    this.file = folder && join(folder, "ai.json");
    this.addresses = { ...ADDRESSES, ...addresses };
    this.saved = {};
    try {
      this.saved = JSON.parse(readFileSync(this.file, "utf8"));
    } catch {} // It isn't connected yet.
  }

  summary() {
    const { kind, model, address } = this.saved;
    return { ready: Boolean(kind && model), kind: kind ?? "", model: model ?? "", address: kind === "other" ? address : "" };
  }

  headers({ kind, key }) {
    if (kind === "claude") return { "x-api-key": key, "anthropic-version": "2023-06-01" };
    return key ? { authorization: `Bearer ${key}` } : {};
  }

  /** Calls the AI, and says in plain words what's wrong when it doesn't work. */
  async call(connection, path, options = {}) {
    const name = NAMES[connection.kind];
    let response;
    try {
      // A key doesn't go along to another address.
      response = await fetch(`${connection.address}${path}`, { redirect: "error", ...options, headers: { "content-type": "application/json", ...this.headers(connection) } });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new SiteError(connection.kind === "other" ? "There's no answer at that address. With Docker, localhost is the container itself, so use the address of the machine that the AI runs on." : `${name} can't be reached. Check the internet connection of the machine that runs OSSite.`, 502, "ai");
    }
    if (response.ok) return response;
    const answer = await response.json().catch(() => ({}));
    const said = String(answer.error?.message ?? answer.error ?? "").replace(/\s+/g, " ").slice(0, 300);
    if (response.status === 401 || response.status === 403) throw new SiteError(`${name} refused the key. Make a new one, and check that its account can use this model.`, 400, "ai_key");
    if (response.status === 429) throw new SiteError(`${name} says it's too much right now, or that your account has run out of credit.${said ? ` It said: ${said}` : ""}`, 502, "ai");
    if (response.status >= 500) throw new SiteError(`${name} is too busy or has a problem. Try again in a minute.`, 502, "ai");
    throw new SiteError(`${name} answered with an error (${response.status}).${said ? ` It said: ${said}` : ""}`, 502, "ai");
  }

  async models(connection = this.saved) {
    if (!connection.kind) throw new SiteError("Connect an AI first.", 409, "ai_off");
    const response = await this.call(connection, connection.kind === "claude" ? "/models?limit=100" : "/models", { signal: AbortSignal.timeout(20_000) });
    const { data } = await response.json().catch(() => ({}));
    if (!Array.isArray(data)) throw new SiteError("That address answers, but not with a list of models. It has to work like OpenAI's API, and often ends in /v1.", 400, "ai");
    let list = data.filter((one) => typeof one?.id === "string");
    if (connection.kind === "openai") list = list.filter((one) => /^(?:gpt-|chatgpt-|o\d)/.test(one.id) && !OTHER_USE.test(one.id)).sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
    return list.slice(0, 200).map((one) => ({ id: one.id, name: String(one.display_name ?? one.id), most: Number(one.max_tokens) || 0 }));
  }

  async connect({ kind, key = "", address = "" }) {
    if (!Object.hasOwn(NAMES, kind)) throw new SiteError("Choose which AI to connect.");
    let place = this.addresses[kind];
    if (kind === "other") {
      const url = URL.parse(String(address).trim());
      if (!url || !/^https?:$/.test(url.protocol) || url.username || url.search || url.hash) throw new SiteError("Type the whole address, such as http://192.168.1.20:11434/v1.");
      place = url.href.replace(/\/+$/, "");
      if (url.pathname === "/") place += "/v1";
    }
    // An empty key keeps the one there is, but only for the address that it was given for.
    const same = this.saved.kind === kind && this.saved.address === place;
    const given = String(key).trim() || (same ? this.saved.key : "");
    if (!given && kind !== "other") throw new SiteError("Paste your key.");
    if (/[^\x21-\x7e]/.test(given)) throw new SiteError("That isn't a key. Copy it again, without spaces.");
    const connection = { kind, key: given, address: place };
    const models = await this.models(connection);
    if (!models.length) throw new SiteError("There are no models there that can write a page.", 400, "ai");
    const usual = kind === "claude" ? /opus/ : kind === "openai" ? /^gpt-[\d.]+$/ : /./;
    const model = (same && models.find((one) => one.id === this.saved.model)) || models.find((one) => usual.test(one.id)) || models[0];
    this.write({ ...connection, model: model.id, most: model.most });
    return { ...this.summary(), models };
  }

  async choose(model) {
    const found = (await this.models()).find((one) => one.id === model);
    if (!found) throw new SiteError("That model isn't there any more. Choose another one.");
    this.write({ ...this.saved, model: found.id, most: found.most });
    return this.summary();
  }

  disconnect() {
    if (this.file) rmSync(this.file, { force: true });
    this.saved = {};
    return this.summary();
  }

  write(values) {
    if (!this.file) throw new SiteError("This copy of OSSite has no place to keep the key.", 500);
    try {
      mkdirSync(this.folder, { recursive: true, mode: 0o700 });
      writeFileSync(`${this.file}.new`, JSON.stringify(values, null, 2) + "\n", { mode: 0o600 });
      renameSync(`${this.file}.new`, this.file);
    } catch (error) {
      if (!["EACCES", "EPERM", "EROFS"].includes(error.code)) throw error;
      throw new SiteError(`OSSite can't write to ${this.folder}. With Docker, run "bash install/docker.sh" again, or give the folder "data" to the user that OSSite runs as.`, 500, "read_only");
    }
    this.saved = values;
  }

  /** What the AI writes, piece by piece. */
  async *build(given, signal) {
    const { kind, model, most } = this.saved;
    if (!model) throw new SiteError("Connect an AI first.", 409, "ai_off");
    const system = instructions();
    const prompt = request(given);
    const claude = kind === "claude";
    const body = claude
      ? { model, stream: true, max_tokens: Math.min(most || 8192, MOST), system, messages: [{ role: "user", content: prompt }] }
      : { model, stream: true, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] };
    const response = await this.call(this.saved, claude ? "/messages" : "/chat/completions", { method: "POST", body: JSON.stringify(body), signal });
    let ended = "";
    for await (const event of events(response.body)) {
      const problem = event.type === "error" || event.error;
      if (problem) throw new SiteError(`${NAMES[kind]} stopped halfway. ${String(event.error?.message ?? "").slice(0, 300)}`.trim(), 502, "ai");
      const text = claude ? event.type === "content_block_delta" && event.delta?.type === "text_delta" && event.delta.text : event.choices?.[0]?.delta?.content;
      if (text) yield text;
      ended = (claude ? event.delta?.stop_reason : event.choices?.[0]?.finish_reason) || ended;
    }
    if (ended === "refusal" || ended === "content_filter") throw new SiteError("The AI didn't want to write this. Say it in another way.", 502, "ai");
    if (ended === "max_tokens" || ended === "length") throw new SiteError("It got too long for this model, so it isn't finished. Ask for less at a time, or choose another model.", 502, "ai_long");
    if (!ended) throw new SiteError("The connection to the AI broke off, so it isn't finished. Try again.", 502, "ai");
  }
}

/** The events of a streamed answer. Each is a line that starts with "data:". */
async function* events(stream) {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const part of stream) {
    rest += decoder.decode(part, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      try {
        yield JSON.parse(line.slice(5));
      } catch {} // "[DONE]" at the end isn't JSON.
    }
  }
}
