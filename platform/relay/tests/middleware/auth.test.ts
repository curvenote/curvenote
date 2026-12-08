import { describe, it, expect, beforeEach, vi } from "vitest";
import { app } from "../../app/app.js";
import { registry } from "../../app/plugins/registry.js";
import { relayConfig } from "../../app/relay-config.js";
import { makeTestPlugin } from "../../app/test-plugin.js";

beforeEach(() => {
  registry.clear();
  registry.register(makeTestPlugin("checker"));
});

describe("API Key Auth Middleware", () => {
  it("allows requests with valid API key", async () => {
    const res = await app.request("/api/v1/services", {
      headers: { Authorization: "Bearer test-api-key" },
    });
    expect(res.status).toBe(200);
  });

  it("rejects requests without Authorization header", async () => {
    const res = await app.request("/api/v1/services");
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain("Missing Authorization");
  });

  it("rejects requests with invalid API key", async () => {
    const res = await app.request("/api/v1/services", {
      headers: { Authorization: "Bearer wrong-key" },
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain("Invalid API key");
  });

  it("rejects requests with wrong auth scheme", async () => {
    const res = await app.request("/api/v1/services", {
      headers: { Authorization: "Basic test-api-key" },
    });
    expect(res.status).toBe(401);
  });

  it("does not require auth for GET /api/v1 (API health)", async () => {
    const res = await app.request("/api/v1");
    expect(res.status).toBe(200);
  });

  it("does not require auth for ingest routes", async () => {
    const res = await app.request(
      "/api/v1/ingest/33333333-3333-4333-8333-333333333333",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
    );
    expect(res.status).not.toBe(401);
  });
});

describe("API Key Auth Middleware: named client keys", () => {
  it("accepts a named client key", async () => {
    const res = await app.request("/api/v1/services", {
      headers: { Authorization: "Bearer test-client-a-key" },
    });
    expect(res.status).toBe(200);
  });

  it("accepts each of several named client keys, and still the main apiKey", async () => {
    for (const key of ["test-reviewer-client-key", "test-api-key"]) {
      const res = await app.request("/api/v1/services", {
        headers: { Authorization: `Bearer ${key}` },
      });
      expect(res.status).toBe(200);
    }
  });

  it("rejects a key that is neither the apiKey nor a client key", async () => {
    const res = await app.request("/api/v1/services", {
      headers: { Authorization: "Bearer test-client-a-key-extra" },
    });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toContain("Invalid API key");
  });

  it("rejects a client name used as a key", async () => {
    const res = await app.request("/api/v1/services", {
      headers: { Authorization: "Bearer client-a" },
    });
    expect(res.status).toBe(401);
  });

  it("works when clientKeys is not configured", async () => {
    const saved = relayConfig().clientKeys;
    relayConfig().clientKeys = undefined;
    try {
      const ok = await app.request("/api/v1/services", {
        headers: { Authorization: "Bearer test-api-key" },
      });
      expect(ok.status).toBe(200);
      const denied = await app.request("/api/v1/services", {
        headers: { Authorization: "Bearer test-client-a-key" },
      });
      expect(denied.status).toBe(401);
    } finally {
      relayConfig().clientKeys = saved;
    }
  });

  it("logs the client name that authenticated, never the key", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await app.request("/api/v1/services", {
        headers: { Authorization: "Bearer test-client-a-key" },
      });
      const logged = info.mock.calls.map((call) => call.join(" ")).join("\n");
      expect(logged).toContain('"client-a"');
      expect(logged).not.toContain("test-client-a-key");
    } finally {
      info.mockRestore();
    }
  });

  it("does not log the client on status polls", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      for (const path of [
        "/api/v1/services/checker/instances/a/status",
        "/api/v1/services/checker/instances/a/check/x/status",
      ]) {
        await app.request(path, {
          method: "POST",
          headers: {
            Authorization: "Bearer test-client-a-key",
            "Content-Type": "application/json",
          },
          body: "{}",
        });
      }
      expect(info).not.toHaveBeenCalled();
    } finally {
      info.mockRestore();
    }
  });
});
