import { timingSafeEqual } from "node:crypto";
import { createMiddleware } from "hono/factory";
import { relayConfig } from "../relay-config.js";

function keyMatches(expected: string, received: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * API key authentication middleware.
 * Validates Authorization: Bearer <key> against app-config: `apiKey`, or any key in `clientKeys`
 * (one per named client). Every configured key is compared, so timing does not reveal which one
 * matched. Logs the client name that authenticated, never the key, except on status polls.
 * Applied to SCMS-facing routes only (not webhook ingestion).
 */
export const apiKeyAuth = createMiddleware(async (c, next) => {
  const { apiKey, clientKeys } = relayConfig();
  if (!apiKey) {
    console.error("apiKey is not set in app-config");
    return c.json({ error: "Server configuration error" }, 500);
  }

  const authHeader = c.req.header("Authorization");
  if (!authHeader) {
    return c.json({ error: "Missing Authorization header" }, 401);
  }

  const [scheme, token] = authHeader.split(" ");
  if (scheme !== "Bearer" || !token) {
    return c.json({ error: "Invalid Authorization header format" }, 401);
  }

  let client: string | undefined;
  if (keyMatches(apiKey, token)) client = "default";
  for (const [name, key] of Object.entries(clientKeys ?? {})) {
    if (keyMatches(key, token) && client === undefined) client = name;
  }
  if (client === undefined) {
    return c.json({ error: "Invalid API key" }, 401);
  }

  // Status polls (a client asks every few seconds while a scan runs) would write a line each:
  // the audit line is for the calls that start or change something.
  if (!c.req.path.endsWith("/status")) {
    console.info(`[relay] authenticated client "${client}": ${c.req.method} ${c.req.path}`);
  }
  await next();
});
