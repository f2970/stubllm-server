import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import type { FixtureFile } from "../src/fixtures.ts";
import { parseFixtures, selectFixture } from "../src/fixtures.ts";
import { createStubServer } from "../src/server.ts";

const fixtureFile: FixtureFile = parseFixtures({
  fixtures: [
    { id: "hello", match: { contains: "hello" }, response: { content: "Hi there." }, chunks: ["Hi", " there."] },
    { id: "json", match: { regex: "schema|json" }, response: { content: "object" } },
    { id: "fallback", match: {}, response: { content: "fallback" } }
  ]
});

test("selects first matching fixture", () => {
  assert.equal(selectFixture(fixtureFile, "say hello")?.id, "hello");
  assert.equal(selectFixture(fixtureFile, "json schema")?.id, "json");
  assert.equal(selectFixture(fixtureFile, "anything")?.id, "fallback");
});

test("regex match is case insensitive", () => {
  assert.equal(selectFixture(fixtureFile, "JSON SCHEMA")?.id, "json");
});

test("rejects malformed fixtures", () => {
  assert.throws(() => parseFixtures({ fixtures: [{ id: "x", match: {}, response: {} }] }), /content/);
});

async function withServer(run: (base: string) => Promise<void>): Promise<void> {
  const server = createStubServer({ fixtures: fixtureFile });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("health endpoint reports fixture count", async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, fixtures: 3 });
  });
});

test("chat completion is deterministic", async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "local", messages: [{ role: "user", content: "hello" }] })
    });
    assert.equal(response.status, 200);
    const body = await response.json() as { id: string; choices: Array<{ message: { content: string } }> };
    assert.equal(body.id, "stub-hello");
    assert.equal(body.choices[0].message.content, "Hi there.");
  });
});

test("streams newline-delimited chunks", async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "hello" }], stream: true })
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /ndjson/);
    const lines = (await response.text()).trim().split("\n").map((line) => JSON.parse(line) as { choices?: Array<{ delta?: { content?: string } }>; done?: boolean });
    assert.equal(lines.at(-1)?.done, true);
    const text = lines.map((line) => line.choices?.[0]?.delta?.content ?? "").join("");
    assert.equal(text, "Hi there.");
  });
});
