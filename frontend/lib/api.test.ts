import { afterEach, expect, it, vi } from "vitest";
import { api, describeHttpError, registerSessionTokenProvider } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("uses the registered Clerk token provider for authenticated API requests", async () => {
  const unregister = registerSessionTokenProvider(async () => "clerk-session-token");
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(JSON.stringify({ id: "profile" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);

  try {
    const response = await api<{ id: string }>("/api/v1/auth/me");

    expect(response.data).toEqual({ id: "profile" });
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("Authorization"))
      .toBe("Bearer clerk-session-token");
  } finally {
    unregister();
  }
});

it("does not describe every profile 401 as an expired session", () => {
  expect(
    describeHttpError(401, { detail: "Authentication required" }, "/api/v1/auth/me"),
  ).toBe("We couldn't verify your sign-in. Refresh the page or sign in again.");
});
