import { deserializeFlags, fetchRemoteFlags, serializeFlags } from "../src/core/remote";
import type { FlagDefinition } from "../src/types";

describe("core/remote", () => {
  test("serializeFlags/deserializeFlags roundtrip", () => {
    const flags: FlagDefinition[] = [{ key: "a", enabled: true, defaultValue: true }];
    const raw = serializeFlags(flags);
    expect(deserializeFlags(raw)).toEqual(flags);
  });

  test("deserializeFlags returns null on malformed input", () => {
    expect(deserializeFlags(null)).toBeNull();
    expect(deserializeFlags("not-json")).toBeNull();
    expect(deserializeFlags(JSON.stringify({ flags: "nope" }))).toBeNull();
  });

  test("fetchRemoteFlags throws on non-OK response and calls onError", async () => {
    const onError = jest.fn();
    const fetchMock = jest.fn(async () => {
      return {
        ok: false,
        status: 500,
        statusText: "NO",
        json: async () => ({}),
      } as unknown as Response;
    });
    globalThis.fetch = fetchMock;

    await expect(
      fetchRemoteFlags({ url: "https://example.com", onError })
    ).rejects.toThrow("HTTP 500");

    expect(onError).toHaveBeenCalled();
  });

  test("fetchRemoteFlags throws when transform does not return array", async () => {
    const fetchMock = jest.fn(async () => {
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () => ({ hello: "world" }),
      } as unknown as Response;
    });
    globalThis.fetch = fetchMock;

    await expect(
      fetchRemoteFlags({
        url: "https://example.com",
        transform: () => ({ nope: true } as unknown as FlagDefinition[]),
      })
    ).rejects.toThrow("not an array");
  });
});

