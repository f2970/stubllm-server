import { readFileSync } from "node:fs";

export interface FixtureMatch {
  contains?: string;
  regex?: string;
}

export interface FixtureResponse {
  content: string;
  role?: string;
}

export interface Fixture {
  id: string;
  match: FixtureMatch;
  response: FixtureResponse;
  chunks?: string[];
}

export interface FixtureFile {
  fixtures: Fixture[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(`invalid fixtures: ${message}`);
}

export function parseFixtures(raw: unknown): FixtureFile {
  if (!isRecord(raw) || !Array.isArray(raw.fixtures)) fail("fixtures must be an array");
  const fixtures = raw.fixtures.map((item, index): Fixture => {
    if (!isRecord(item)) fail(`fixture ${index} is not an object`);
    if (typeof item.id !== "string" || item.id.length === 0) fail(`fixture ${index} id`);
    if (!isRecord(item.match)) fail(`fixture ${item.id} match`);
    if (!isRecord(item.response)) fail(`fixture ${item.id} response`);
    if (typeof item.response.content !== "string") fail(`fixture ${item.id} content`);
    if (item.response.role !== undefined && typeof item.response.role !== "string") fail(`fixture ${item.id} role`);
    if (item.match.contains !== undefined && typeof item.match.contains !== "string") fail(`fixture ${item.id} contains`);
    if (item.match.regex !== undefined && typeof item.match.regex !== "string") fail(`fixture ${item.id} regex`);
    if (item.match.regex !== undefined) {
      try {
        new RegExp(item.match.regex);
      } catch {
        fail(`fixture ${item.id} regex invalid`);
      }
    }
    if (item.chunks !== undefined) {
      if (!Array.isArray(item.chunks) || item.chunks.some((chunk) => typeof chunk !== "string")) {
        fail(`fixture ${item.id} chunks`);
      }
    }
    return {
      id: item.id,
      match: {
        contains: item.match.contains as string | undefined,
        regex: item.match.regex as string | undefined
      },
      response: {
        content: item.response.content,
        role: item.response.role as string | undefined
      },
      chunks: item.chunks as string[] | undefined
    };
  });
  return { fixtures };
}

export function loadFixtures(path: string): FixtureFile {
  return parseFixtures(JSON.parse(readFileSync(path, "utf8")));
}

export function selectFixture(file: FixtureFile, prompt: string): Fixture | undefined {
  const lower = prompt.toLowerCase();
  return file.fixtures.find((fixture) => {
    if (fixture.match.contains !== undefined && !lower.includes(fixture.match.contains.toLowerCase())) return false;
    if (fixture.match.regex !== undefined && !new RegExp(fixture.match.regex, "i").test(prompt)) return false;
    return true;
  });
}
