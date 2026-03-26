import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  FeatureFlagProvider,
  useFlag,
  useFlagResult,
  useFlags,
  useFlagVariant,
  useFeatureFlagOverride,
  useFlagStatus,
  useSetUser,
  useRefreshFlags,
} from "../src/index";
import type { FlagDefinition, StorageAdapter, UserContext } from "../src/types";

function Harness() {
  const a = useFlag("a", false);
  const res = useFlagResult("a", false);
  const many = useFlags({ a: false, theme: "light" as const });
  const variant = useFlagVariant("exp");
  const { enable, disable, set, remove } = useFeatureFlagOverride("a");
  const { isLoading, error, lastUpdated } = useFlagStatus();
  const setUser = useSetUser();
  const refresh = useRefreshFlags();

  return (
    <div>
      <div data-testid="a">{String(a)}</div>
      <div data-testid="reason">{res.reason}</div>
      <div data-testid="many">{`${String(many.a)}:${many.theme}`}</div>
      <div data-testid="variant">{variant ?? "null"}</div>
      <div data-testid="status">{`${String(isLoading)}:${String(Boolean(error))}:${String(lastUpdated ?? "null")}`}</div>

      <button onClick={() => enable()}>enable</button>
      <button onClick={() => disable()}>disable</button>
      <button onClick={() => set("forced")}>set</button>
      <button onClick={() => remove()}>remove</button>
      <button onClick={() => setUser({ id: "u2", attributes: { plan: "pro" } })}>setUser</button>
      <button onClick={() => refresh()}>refresh</button>
    </div>
  );
}

describe("FeatureFlagProvider + hooks", () => {
  test("evaluates flags and supports overrides", () => {
    const flags: FlagDefinition[] = [
      { key: "a", enabled: true, defaultValue: true },
      { key: "theme", enabled: true, defaultValue: "dark" },
      {
        key: "exp",
        enabled: true,
        defaultValue: "control",
        variants: [
          { key: "control", value: "control", weight: 1 },
          { key: "treatment", value: "treatment", weight: 1 },
        ],
      },
    ];

    render(
      <FeatureFlagProvider flags={flags}>
        <Harness />
      </FeatureFlagProvider>
    );

    expect(screen.getByTestId("a").textContent).toBe("true");
    expect(screen.getByTestId("many").textContent).toBe("true:dark");
    expect(screen.getByTestId("variant").textContent).not.toBe("null");

    fireEvent.click(screen.getByText("disable"));
    expect(screen.getByTestId("a").textContent).toBe("false");
    expect(screen.getByTestId("reason").textContent).toBe("OVERRIDE");

    fireEvent.click(screen.getByText("set"));
    expect(screen.getByTestId("a").textContent).toBe("forced");
    expect(screen.getByTestId("reason").textContent).toBe("OVERRIDE");

    fireEvent.click(screen.getByText("remove"));
    expect(screen.getByTestId("a").textContent).toBe("true");
  });

  test("remote refresh updates flags and status", async () => {
    const fetchMock = jest.fn(async () => {
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () =>
          [
            { key: "a", enabled: true, defaultValue: true },
            { key: "theme", enabled: true, defaultValue: "dark" },
          ] satisfies FlagDefinition[],
      } as unknown as Response;
    });

    globalThis.fetch = fetchMock;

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

    render(
      <FeatureFlagProvider
        flags={[{ key: "a", enabled: true, defaultValue: false }]}
        remote={{ url: "https://example.com/flags", pollingInterval: 0 }}
        storage={storage}
      >
        <Harness />
      </FeatureFlagProvider>
    );

    // initial fetch happens on mount
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    // should have updated theme + a to true
    await waitFor(() => expect(screen.getByTestId("many").textContent).toBe("true:dark"));

    fireEvent.click(screen.getByText("refresh"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  test("targeting respects user updates via useSetUser", async () => {
    const flags: FlagDefinition[] = [
      {
        key: "beta",
        enabled: true,
        defaultValue: true,
        targeting: [{ attribute: "plan", operator: "eq", value: "pro" }],
      },
    ];

    function TargetHarness() {
      const beta = useFlag("beta", false);
      const setUser = useSetUser();
      return (
        <div>
          <div data-testid="beta">{String(beta)}</div>
          <button onClick={() => setUser({ id: "u1", attributes: { plan: "pro" } } as UserContext)}>
            pro
          </button>
        </div>
      );
    }

    render(
      <FeatureFlagProvider flags={flags} user={{ id: "u1", attributes: { plan: "free" } }}>
        <TargetHarness />
      </FeatureFlagProvider>
    );

    expect(screen.getByTestId("beta").textContent).toBe("false");
    fireEvent.click(screen.getByText("pro"));
    await waitFor(() => expect(screen.getByTestId("beta").textContent).toBe("true"));
  });
});

