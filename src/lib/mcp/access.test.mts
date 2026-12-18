import { describe, expect, it, mock } from "bun:test";

const queries: { table: string; owner?: string }[] = [];
const createClient = mock(() => ({
  from: (table: string) => {
    const query = { table, owner: undefined as string | undefined };
    queries.push(query);
    const builder = {
      select: () => builder,
      eq: (column: string, value: string) => {
        if (column === "user_id") query.owner = value;
        return builder;
      },
      order: () => builder,
      limit: async () => ({ data: [], error: null }),
    };
    return builder;
  },
}));
mock.module("@supabase/supabase-js", () => ({ createClient }));
const { supabaseForUser } = await import("./supabase");
const tools = await Promise.all([
  import("./tools/list-watchlist"),
  import("./tools/list-ratings"),
  import("./tools/list-watch-history"),
]);
const { default: mcp } = await import("./index");
const { createTanStackMcpHandler } = await import("@lovable.dev/mcp-js/stacks/tanstack");
const context = (id: string | null, authenticated = true, token: string | null = "test-token") => ({
  isAuthenticated: () => authenticated,
  getUserId: () => id,
  getToken: () => token,
});

describe("MCP caller boundaries", () => {
  it("accepts only the exact ChatGPT origin and exposes the OAuth challenge without granting anonymous access", async () => {
    const handle = createTanStackMcpHandler(mcp, { resourcePath: "/mcp" });
    const preflight = await handle({ request: new Request("https://playhubz.lovable.app/mcp", {
      method: "OPTIONS", headers: { Origin: "https://chatgpt.com", "Access-Control-Request-Method": "POST" },
    }) });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("https://chatgpt.com");
    expect(preflight.headers.get("Access-Control-Expose-Headers")).toContain("WWW-Authenticate");
    const unauthenticated = await handle({ request: new Request("https://playhubz.lovable.app/mcp", {
      method: "POST", headers: { Origin: "https://chatgpt.com", "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }) });
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("WWW-Authenticate")).toContain('resource_metadata="https://playhubz.lovable.app/.well-known/oauth-protected-resource"');
    const rejected = await handle({ request: new Request("https://playhubz.lovable.app/mcp", {
      method: "OPTIONS", headers: { Origin: "https://untrusted.invalid", "Access-Control-Request-Method": "POST" },
    }) });
    expect(rejected.status).toBe(403);
  });
  it("rejects unauthenticated callers, missing identity and missing tokens before creating a client", () => {
    const before = createClient.mock.calls.length;
    for (const ctx of [context("user-a", false), context(null), context("user-a", true, null)]) {
      expect(() => supabaseForUser(ctx as never)).toThrow();
    }
    expect(createClient.mock.calls.length).toBe(before);
  });
  for (const module of tools) {
    it(`${module.default.name} scopes the query to the verified caller, never input identity`, async () => {
      process.env.SUPABASE_URL = "https://app.invalid";
      process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
      for (const id of ["user-a", "user-b"]) {
        await module.default.handler({} as never, context(id) as never);
        expect(queries.at(-1)?.owner).toBe(id);
        const options = createClient.mock.calls.at(-1)?.[2];
        expect(options?.global.headers.Authorization).toBe("Bearer test-token");
        expect(options?.auth.persistSession).toBe(false);
      }
    });
  }
});