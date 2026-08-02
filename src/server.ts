import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { URL } from "node:url";
import type { Fixture, FixtureFile } from "./fixtures.ts";
import { selectFixture } from "./fixtures.ts";

export interface StubServerOptions {
  fixtures: FixtureFile;
}

interface ChatMessage {
  role?: string;
  content?: string;
}

interface ChatRequest {
  model?: string;
  messages?: ChatMessage[];
  prompt?: string;
  stream?: boolean;
}

const MAX_BODY = 1_000_000;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store"
  });
  res.end(payload);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY) throw new Error("request body too large");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function promptFrom(body: ChatRequest): string {
  if (typeof body.prompt === "string") return body.prompt;
  if (!Array.isArray(body.messages)) return "";
  for (let i = body.messages.length - 1; i >= 0; i -= 1) {
    const message = body.messages[i];
    if (message.role === "user" && typeof message.content === "string") return message.content;
  }
  return "";
}

function completionBody(fixture: Fixture, model: string, prompt: string): unknown {
  const content = fixture.response.content;
  return {
    id: `stub-${fixture.id}`,
    object: "chat.completion",
    created: 0,
    model,
    choices: [{ index: 0, message: { role: fixture.response.role ?? "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: prompt.length, completion_tokens: content.length, total_tokens: prompt.length + content.length }
  };
}

function streamChunks(fixture: Fixture): string[] {
  return fixture.chunks && fixture.chunks.length > 0 ? fixture.chunks : [fixture.response.content];
}

function writeStream(res: ServerResponse, fixture: Fixture, model: string): void {
  res.writeHead(200, {
    "content-type": "application/x-ndjson; charset=utf-8",
    "cache-control": "no-store",
    "transfer-encoding": "chunked"
  });
  const id = `stub-${fixture.id}`;
  for (const chunk of streamChunks(fixture)) {
    res.write(`${JSON.stringify({ id, object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta: { content: chunk }, finish_reason: null }] })}\n`);
  }
  res.write(`${JSON.stringify({ id, object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n`);
  res.write(`${JSON.stringify({ done: true })}\n`);
  res.end();
}

async function handle(req: IncomingMessage, res: ServerResponse, fixtures: FixtureFile): Promise<void> {
  const url = new URL(req.url ?? "/", "http://stub.local");
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, fixtures: fixtures.fixtures.length });
    return;
  }
  if (req.method !== "POST" || (url.pathname !== "/v1/chat/completions" && url.pathname !== "/v1/completions")) {
    sendJson(res, 404, { error: "not found" });
    return;
  }
  let body: ChatRequest;
  try {
    body = JSON.parse(await readBody(req)) as ChatRequest;
  } catch {
    sendJson(res, 400, { error: "invalid json" });
    return;
  }
  const prompt = promptFrom(body);
  const fixture = selectFixture(fixtures, prompt);
  if (!fixture) {
    sendJson(res, 404, { error: "no fixture matched" });
    return;
  }
  const model = typeof body.model === "string" ? body.model : "stub";
  if (body.stream === true) {
    writeStream(res, fixture, model);
    return;
  }
  sendJson(res, 200, completionBody(fixture, model, prompt));
}

export function createStubServer(options: StubServerOptions) {
  const fixtures = options.fixtures;
  return createServer((req, res) => {
    handle(req, res, fixtures).catch((error: unknown) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(res, 500, { error: error instanceof Error ? error.message : "internal error" });
    });
  });
}
