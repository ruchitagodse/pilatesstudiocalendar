import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

function fixture(url: string, options: { failCache?: boolean; mode?: string; method?: string } = {}) {
  const listeners = new Map<string, (event: unknown) => void>();
  let open!: () => void;
  const gate = new Promise<void>(resolve => { open = resolve; });
  const put = vi.fn(async (_request: unknown, response: Response) => { expect(await response.text()).toBe("public asset"); });
  const cache = { put };
  const fetchResponse = new Response("public asset", { status: 200 });
  const fetch = vi.fn(async () => fetchResponse);
  const match = vi.fn(async () => undefined);
  const caches = { match, open: vi.fn(async () => { await gate; if (options.failCache) throw new Error("Cache unavailable"); return cache; }) };
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL, fetch, caches,
    self: { location: { origin: "https://studio.example.test" }, addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(name, listener) },
  });
  let result: Promise<Response> | undefined;
  const pending: Promise<unknown>[] = [];
  listeners.get("fetch")!({ request: { url, mode: options.mode ?? "cors", method: options.method ?? "GET" }, respondWith: (response: Promise<Response>) => { result = response; }, waitUntil: (work: Promise<unknown>) => pending.push(work) });
  return { get result() { return result; }, pending, open, put, fetch, match };
}

describe("public-only service worker caching", () => {
  it("clones a public asset before its returned body is consumed while cache opening is delayed", async () => {
    const f = fixture("https://studio.example.test/_next/static/chunks/example.js");
    expect(await (await f.result!).text()).toBe("public asset");
    expect(f.pending).toHaveLength(1);
    f.open(); await Promise.all(f.pending);
    expect(f.put).toHaveBeenCalledOnce();
  });
  it("preserves the online response when a public cache write cannot start", async () => {
    const f = fixture("https://studio.example.test/icons/example.png", { failCache: true });
    expect(await (await f.result!).text()).toBe("public asset");
    f.open(); await expect(Promise.all(f.pending)).resolves.toEqual([undefined]);
    expect(f.put).not.toHaveBeenCalled();
  });
  it("does not cache private pages, API responses, foreign origins or mutations", async () => {
    for (const url of ["https://studio.example.test/studio/usage", "https://studio.example.test/api/auth/session", "https://outside.example.test/_next/static/example.js"]) {
      const f = fixture(url);
      expect(f.result).toBeUndefined(); expect(f.match).not.toHaveBeenCalled(); expect(f.fetch).not.toHaveBeenCalled();
    }
    const post = fixture("https://studio.example.test/_next/static/example.js", { method: "POST" });
    expect(post.result).toBeUndefined();
    const navigation = fixture("https://studio.example.test/studio/usage", { mode: "navigate" });
    expect(await (await navigation.result!).text()).toBe("public asset");
    expect(navigation.pending).toHaveLength(0); expect(navigation.put).not.toHaveBeenCalled();
  });
});
