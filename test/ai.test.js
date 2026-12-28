import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { instructions } from "../src/ai-prompt.js";
import { Assistant } from "../src/ai.js";

const KEY = "sk-secret-1234567890";
const line = (value) => `data: ${typeof value === "string" ? value : JSON.stringify(value)}\n\n`;

/** Stands in for an AI. It answers the way both kinds of API do. */
async function standIn(t, state = {}) {
  const server = createServer(async (request, response) => {
    const parts = [];
    for await (const part of request) parts.push(part);
    state.asked = { url: request.url, headers: request.headers, body: parts.length ? JSON.parse(Buffer.concat(parts)) : null };
    const claude = request.headers["x-api-key"];
    const key = claude ?? request.headers.authorization?.slice(7);
    if (state.key !== undefined && key !== state.key) return response.writeHead(401).end(JSON.stringify({ error: { message: `bad key ${key}` } }));
    if (state.status) return response.writeHead(state.status).end(JSON.stringify({ error: { message: state.said } }));
    if (request.url.startsWith("/v1/models")) return response.end(JSON.stringify({ data: state.models ?? [{ id: "claude-sonnet-9", display_name: "Sonnet", max_tokens: 5000 }, { id: "claude-opus-9", display_name: "Opus", max_tokens: 900_000 }] }));
    response.writeHead(200, { "content-type": "text/event-stream" });
    const pieces = state.pieces ?? ["<sec", "tion>é", "</section>"];
    if (claude) {
      response.write(`event: message_start\n${line({ type: "message_start", message: {} })}event: ping\n${line({ type: "ping" })}`);
      response.write(line({ type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hm" } }));
      for (const text of pieces) response.write(line({ type: "content_block_delta", delta: { type: "text_delta", text } }));
      if (state.ended !== null) response.write(line({ type: "message_delta", delta: { stop_reason: state.ended ?? "end_turn" } }));
      return response.end(line({ type: "message_stop" }));
    }
    for (const content of pieces) response.write(line({ choices: [{ delta: { content }, finish_reason: null }] }));
    response.end(line({ choices: [{ delta: {}, finish_reason: state.ended ?? "stop" }] }) + line("[DONE]"));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const folder = mkdtempSync(join(tmpdir(), "ossite-data-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const address = `http://127.0.0.1:${server.address().port}/v1`;
  return { state, folder, address, options: { folder, addresses: { claude: address, openai: address } } };
}
const all = async (assistant, given = {}) => {
  let text = "";
  for await (const piece of assistant.build({ scope: "page", wish: "Shorter", html: "<section>Now</section>", name: "Bakery", ...given })) text += piece;
  return text;
};

test("Claude is asked the way its API wants", async (t) => {
  const { state, folder, options } = await standIn(t);
  const assistant = new Assistant(options);
  const { models, ...summary } = await assistant.connect({ kind: "claude", key: ` ${KEY} ` });
  assert.equal(models.length, 2);
  assert.deepEqual(summary, { ready: true, kind: "claude", model: "claude-opus-9", address: "" });
  assert.equal(await all(assistant), "<section>é</section>");
  const { headers, body } = state.asked;
  assert.equal(headers["x-api-key"], KEY);
  assert.equal(headers["anthropic-version"], "2023-06-01");
  assert.equal(body.max_tokens, 64_000);
  assert.equal(body.system, instructions());
  assert.match(body.messages[0].content, /Bakery[\s\S]*<section>Now<\/section>[\s\S]*Shorter/);
  // The key is on disk for the owner only, and nowhere else.
  assert.equal(statSync(join(folder, "ai.json")).mode & 0o777, 0o600);
  assert.ok(!JSON.stringify([models, summary]).includes(KEY));
  assert.equal(new Assistant(options).summary().ready, true);
  await assistant.choose("claude-sonnet-9");
  await all(assistant);
  assert.equal(state.asked.body.max_tokens, 5000);
  assistant.disconnect();
  assert.equal(new Assistant(options).summary().ready, false);
  await assert.rejects(all(assistant), /Connect an AI/);
});

test("OpenAI and what works like it are asked in their own way", async (t) => {
  const { state, options, address } = await standIn(t, { models: [{ id: "gpt-9-mini", created: 3 }, { id: "gpt-9", created: 2 }, { id: "gpt-9-audio", created: 9 }, { id: "text-embedding-3", created: 9 }] });
  const assistant = new Assistant(options);
  const { models, model } = await assistant.connect({ kind: "openai", key: KEY });
  assert.deepEqual(models.map((one) => one.id), ["gpt-9-mini", "gpt-9"]);
  assert.equal(model, "gpt-9");
  assert.equal(await all(assistant), "<section>é</section>");
  assert.equal(state.asked.headers.authorization, `Bearer ${KEY}`);
  assert.equal(state.asked.body.messages[0].role, "system");
  // One at home needs no key, and /v1 can be left out.
  await assistant.connect({ kind: "other", address: address.replace("/v1", "/") });
  assert.equal(assistant.summary().address, address);
  assert.equal(state.asked.headers.authorization, undefined);
});

test("a key never goes to another address than it was given for", async (t) => {
  const first = await standIn(t);
  const second = await standIn(t);
  const assistant = new Assistant(first.options);
  await assistant.connect({ kind: "other", address: first.address, key: KEY });
  await assistant.connect({ kind: "other", address: first.address });
  assert.equal(first.state.asked.headers.authorization, `Bearer ${KEY}`);
  await assistant.connect({ kind: "other", address: second.address });
  assert.equal(second.state.asked.headers.authorization, undefined);
  for (const address of ["", "ftp://a/v1", "file:///etc/passwd", "http://me:pw@a/v1"]) await assert.rejects(assistant.connect({ kind: "other", address }), /whole address/);
});

test("problems are explained, without the key in them", async (t) => {
  const { state, options } = await standIn(t, { key: KEY });
  const assistant = new Assistant(options);
  await assert.rejects(assistant.connect({ kind: "claude", key: "sk-wrong-key" }), (error) => /refused the key/.test(error.message) && !error.message.includes("sk-wrong"));
  await assert.rejects(assistant.connect({ kind: "claude", key: "" }), /Paste your key/);
  assert.equal(assistant.summary().ready, false);
  await assistant.connect({ kind: "claude", key: KEY });
  Object.assign(state, { status: 400, said: "Your credit balance is too low" });
  await assert.rejects(all(assistant), /credit balance/);
  state.status = 529;
  await assert.rejects(all(assistant), /too busy/);
  delete state.status;
  for (const [ended, says] of [["max_tokens", /too long/], ["refusal", /didn't want/], [null, /broke off/]]) {
    state.ended = ended;
    await assert.rejects(all(assistant), says);
  }
  await assert.rejects(all(assistant, { wish: " " }), /what you want/);
  await assert.rejects(all(assistant, { scope: "toString" }), /what to build/);
});
