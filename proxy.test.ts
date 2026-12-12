import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { config } from "./proxy";

function refreshesSession(url: string) {
  return unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });
}

describe("privacy page session handling", () => {
  it.each(["/privacy", "/privacy/", "/privacy?source=amazon"])(
    "serves the public notice without refreshing a session at %s",
    (url) => expect(refreshesSession(url)).toBe(false),
  );

  it.each(["/privacy-help", "/privacy/other", "/ads", "/login", "/api/cron/sync"])(
    "preserves session handling for %s",
    (url) => expect(refreshesSession(url)).toBe(true),
  );
});
