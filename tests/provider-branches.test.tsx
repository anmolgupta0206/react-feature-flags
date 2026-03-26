import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { FeatureFlagProvider, useFeatureFlagContext } from "../src/core/provider";
import type { FlagDefinition, StorageAdapter } from "../src/types";

describe("FeatureFlagProvider branches", () => {
  test("useFeatureFlagContext throws outside provider", () => {
    function Bad() {
      useFeatureFlagContext();
      return null;
    }
    expect(() => render(<Bad />)).toThrow(/must be used inside <FeatureFlagProvider>/);
  });

  test("static flags update when prop reference changes", async () => {
    function Show() {
      const { evaluate } = useFeatureFlagContext();
      return <div data-testid="a">{String(evaluate("a", false).value)}</div>;
    }

    const aFalse: FlagDefinition[] = [{ key: "a", enabled: true, defaultValue: false }];
    const aTrue: FlagDefinition[] = [{ key: "a", enabled: true, defaultValue: true }];

    const { rerender, getByTestId } = render(
      <FeatureFlagProvider flags={aFalse}>
        <Show />
      </FeatureFlagProvider>
    );
    expect(getByTestId("a").textContent).toBe("false");

    rerender(
      <FeatureFlagProvider flags={aTrue}>
        <Show />
      </FeatureFlagProvider>
    );
    await waitFor(() => expect(getByTestId("a").textContent).toBe("true"));
  });

  test("remote failure falls back to cache, then fallbackFlags", async () => {
    const mem: Record<string, string> = {};
    const storage: StorageAdapter = {
      getItem: (k) => mem[k] ?? null,
      setItem: (k, v) => {
        mem[k] = v;
      },
      removeItem: (k) => {
        delete mem[k];
      },
    };

    // Seed cache with a flag turning 'a' true
    mem["rff:cache"] = JSON.stringify({
      flags: [{ key: "a", enabled: true, defaultValue: true }],
      ts: Date.now(),
    });

    globalThis.fetch = jest.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;

    function Show() {
      const { evaluate } = useFeatureFlagContext();
      return <div data-testid="a">{String(evaluate("a", false).value)}</div>;
    }

    const first = render(
      <FeatureFlagProvider
        remote={{ url: "https://example.com", pollingInterval: 0 }}
        storage={storage}
        fallbackFlags={[{ key: "a", enabled: true, defaultValue: false }]}
      >
        <Show />
      </FeatureFlagProvider>
    );

    // cache restore should win (true) even though remote throws
    await waitFor(() => expect(first.getByTestId("a").textContent).toBe("true"));
    first.unmount();

    // Now clear cache and ensure fallbackFlags are used on failure
    delete mem["rff:cache"];

    const second = render(
      <FeatureFlagProvider
        remote={{ url: "https://example.com", pollingInterval: 0 }}
        storage={storage}
        fallbackFlags={[{ key: "a", enabled: true, defaultValue: false }]}
      >
        <Show />
      </FeatureFlagProvider>
    );

    await waitFor(() => expect(second.getByTestId("a").textContent).toBe("false"));
    second.unmount();
  });
});

