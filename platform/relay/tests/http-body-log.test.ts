import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  headersForLog,
  httpBodyLogger,
  isHttpBodyLoggingEnabled,
  redactSensitiveInJson,
  truncateForLog,
} from "../app/http-body-log.js";

describe("headersForLog", () => {
  it("redacts sensitive headers", () => {
    const h = new Headers();
    h.set("Content-Type", "application/json");
    h.set("Authorization", "Bearer secret");
    h.set("X-Custom", "ok");
    const out = headersForLog(h);
    expect(out.authorization).toBe("[REDACTED]");
    expect(out["content-type"]).toBe("application/json");
    expect(out["x-custom"]).toBe("ok");
  });
});

describe("truncateForLog", () => {
  it("returns short text unchanged", () => {
    expect(truncateForLog("hi", 10)).toBe("hi");
  });

  it("truncates long text", () => {
    const s = "a".repeat(20);
    expect(truncateForLog(s, 10)).toMatch(/^aaaaaaaaaa…\(truncated, 20 chars\)$/);
  });
});

describe("redactSensitiveInJson", () => {
  it("redacts known keys", () => {
    const out = redactSensitiveInJson({
      apiKey: "secret",
      nested: { webhookSigningSecret: "x" },
      ok: "visible",
    }) as Record<string, unknown>;
    expect(out.apiKey).toBe("[REDACTED]");
    expect((out.nested as Record<string, unknown>).webhookSigningSecret).toBe(
      "[REDACTED]",
    );
    expect(out.ok).toBe("visible");
  });

  it("redacts notify URLs, which carry a notify capability", () => {
    const out = redactSensitiveInJson({
      client_id: "run-1",
      notify_url: "https://scms.example.test/v1/hooks/text-integrity/notify/run-1/cap",
      metadata: { notifyUrl: "https://scms.example.test/notify/run-1/cap" },
    }) as Record<string, unknown>;
    expect(out.client_id).toBe("run-1");
    expect(out.notify_url).toBe("[REDACTED]");
    expect((out.metadata as Record<string, unknown>).notifyUrl).toBe("[REDACTED]");
  });

  it("redacts manuscript text and window text, and drops the query of file links", () => {
    const out = redactSensitiveInJson({
      text: "CONFIDENTIAL manuscript words",
      windows: [{ text: "CONFIDENTIAL window", label: "AI-Generated", start_index: 0 }],
      files: [
        { url: "https://files.example.test/o/sign/a.txt?token=SECRET&x=1", filename: "a.txt" },
      ],
    }) as Record<string, unknown>;
    expect(out.text).toBe("[REDACTED]");
    expect((out.windows as Record<string, unknown>[])[0]).toEqual({
      text: "[REDACTED]",
      label: "AI-Generated",
      start_index: 0,
    });
    expect(out.files).toEqual([
      { url: "https://files.example.test/o/sign/a.txt", filename: "a.txt" },
    ]);
  });

  it("handles arrays", () => {
    const out = redactSensitiveInJson([{ token: "t" }, 1]) as unknown[];
    expect((out[0] as Record<string, unknown>).token).toBe("[REDACTED]");
    expect(out[1]).toBe(1);
  });
});

describe("httpBodyLogger", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("logs neither manuscript text nor a signed link's token", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("HTTP_LOG_BODIES", "1");
    const lines: string[] = [];
    vi.spyOn(console, "info").mockImplementation((line: unknown) => {
      lines.push(String(line));
    });
    const app = new Hono();
    app.use("*", httpBodyLogger);
    app.post("/upload", (c) => c.json({ ok: true }));
    app.post("/report/fetch", (c) =>
      c.json({ text: "CONFIDENTIAL manuscript", windows: [{ text: "CONFIDENTIAL window" }] }),
    );
    await app.request("/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: "run-1",
        files: [{ url: "https://files.example.test/a.txt?token=SECRET", filename: "a.txt" }],
      }),
    });
    await app.request("/report/fetch", { method: "POST" });
    const logged = lines.join("\n");
    expect(lines.length).toBe(2);
    expect(logged).not.toContain("SECRET");
    expect(logged).not.toContain("CONFIDENTIAL");
    expect(logged).toContain("https://files.example.test/a.txt");
  });
});

describe("isHttpBodyLoggingEnabled", () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllEnvs();
  });

  it("is false without HTTP_LOG_BODIES", () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.HTTP_LOG_BODIES;
    expect(isHttpBodyLoggingEnabled()).toBe(false);
  });

  it("is true in development when HTTP_LOG_BODIES=1", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("HTTP_LOG_BODIES", "1");
    expect(isHttpBodyLoggingEnabled()).toBe(true);
  });

  it("is false in production without HTTP_LOG even if HTTP_LOG_BODIES=1", () => {
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.HTTP_LOG;
    vi.stubEnv("HTTP_LOG_BODIES", "1");
    expect(isHttpBodyLoggingEnabled()).toBe(false);
  });

  it("is true in production when both HTTP_LOG and HTTP_LOG_BODIES are set", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("HTTP_LOG", "1");
    vi.stubEnv("HTTP_LOG_BODIES", "1");
    expect(isHttpBodyLoggingEnabled()).toBe(true);
  });
});
