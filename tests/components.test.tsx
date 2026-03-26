import React from "react";
import { render, screen } from "@testing-library/react";
import { FeatureFlagProvider } from "../src/core/provider";
import { FeatureFlag, withFeatureFlag } from "../src/components/FeatureFlag";
import type { FlagDefinition } from "../src/types";

describe("<FeatureFlag> and withFeatureFlag()", () => {
  test("<FeatureFlag> renders children when enabled", () => {
    const flags: FlagDefinition[] = [{ key: "on", enabled: true, defaultValue: true }];
    render(
      <FeatureFlagProvider flags={flags}>
        <FeatureFlag name="on" fallback={<div>off</div>}>
          <div>on</div>
        </FeatureFlag>
      </FeatureFlagProvider>
    );

    expect(screen.getByText("on")).toBeTruthy();
    expect(screen.queryByText("off")).toBeNull();
  });

  test("<FeatureFlag> renders fallback when disabled", () => {
    const flags: FlagDefinition[] = [{ key: "on", enabled: false, defaultValue: true }];
    render(
      <FeatureFlagProvider flags={flags}>
        <FeatureFlag name="on" fallback={<div>off</div>}>
          <div>on</div>
        </FeatureFlag>
      </FeatureFlagProvider>
    );

    expect(screen.getByText("off")).toBeTruthy();
    expect(screen.queryByText("on")).toBeNull();
  });

  test("<FeatureFlag whenValue> matches exact value", () => {
    const flags: FlagDefinition[] = [{ key: "theme", enabled: true, defaultValue: "dark" }];
    render(
      <FeatureFlagProvider flags={flags}>
        <FeatureFlag name="theme" defaultValue="light" whenValue="dark" fallback={<div>light</div>}>
          <div>dark</div>
        </FeatureFlag>
      </FeatureFlagProvider>
    );

    expect(screen.getByText("dark")).toBeTruthy();
    expect(screen.queryByText("light")).toBeNull();
  });

  test("withFeatureFlag renders fallback component when disabled", () => {
    const flags: FlagDefinition[] = [{ key: "beta", enabled: false, defaultValue: true }];

    function Page() {
      return <div>page</div>;
    }
    function Denied() {
      return <div>denied</div>;
    }

    const Protected = withFeatureFlag(Page, { flagKey: "beta", fallback: Denied, defaultValue: false });

    render(
      <FeatureFlagProvider flags={flags}>
        <Protected />
      </FeatureFlagProvider>
    );

    expect(screen.getByText("denied")).toBeTruthy();
    expect(screen.queryByText("page")).toBeNull();
  });

  test("withFeatureFlag renders nothing when disabled and no fallback", () => {
    const flags: FlagDefinition[] = [{ key: "beta", enabled: false, defaultValue: true }];

    function Page() {
      return <div>page</div>;
    }

    const Protected = withFeatureFlag(Page, { flagKey: "beta", defaultValue: false });

    const { container } = render(
      <FeatureFlagProvider flags={flags}>
        <Protected />
      </FeatureFlagProvider>
    );

    expect(screen.queryByText("page")).toBeNull();
    expect(container.textContent).toBe("");
  });
});

