/**
 * Example: Basic web usage
 * Shows: provider, useFlag, FeatureFlag component, targeting, rollout, A/B
 */
import React from "react";
import {
  FeatureFlagProvider,
  FeatureFlag,
  useFlag,
  useFlagResult,
  useFlagStatus,
  useFeatureFlagOverride,
  FlagDefinition,
} from "react-feature-flagkit";

const flags: FlagDefinition[] = [
  { key: "new-dashboard", defaultValue: false, enabled: true },
  { key: "ui-theme", defaultValue: "light", enabled: true },
  {
    key: "beta-export",
    defaultValue: false,
    enabled: true,
    rollout: { percentage: 20 },
  },
  {
    key: "ai-assistant",
    defaultValue: false,
    enabled: true,
    targeting: [
      { attribute: "plan", operator: "eq", value: "pro" },
      { attribute: "country", operator: "eq", value: "IN" },
    ],
  },
  {
    key: "checkout-cta",
    defaultValue: "Buy Now",
    enabled: true,
    variants: [
      { key: "control", value: "Buy Now", weight: 50 },
      { key: "treatment-a", value: "Get Started", weight: 30 },
      { key: "treatment-b", value: "Claim Offer", weight: 20 },
    ],
  },
  {
    key: "promo-banner",
    defaultValue: false,
    enabled: true,
    expiresAt: new Date("2025-12-31T23:59:59Z").getTime(),
  },
];

export function App() {
  return (
    <FeatureFlagProvider
      flags={flags}
      user={{ id: "user-42", attributes: { plan: "pro", country: "IN" } }}
      debug={true}
    >
      <Dashboard />
    </FeatureFlagProvider>
  );
}

function Dashboard() {
  const theme = useFlag<string>("ui-theme", "light");
  const ctaText = useFlag("checkout-cta", "Buy Now");
  const { isLoading } = useFlagStatus();
  if (isLoading) return <div>Loading...</div>;
  return (
    <div className={`app theme-${theme}`}>
      <FeatureFlag name="promo-banner">
        <div>Promo active!</div>
      </FeatureFlag>
      <FeatureFlag name="new-dashboard" fallback={<div>Old Dashboard</div>}>
        <div>New Dashboard</div>
      </FeatureFlag>
      <FeatureFlag name="ai-assistant">
        <div>AI Assistant Panel</div>
      </FeatureFlag>
      <button>{ctaText}</button>
      <DevPanel />
    </div>
  );
}

function DevPanel() {
  const ctl = useFeatureFlagOverride("new-dashboard");
  const { value, reason } = useFlagResult("new-dashboard", false);
  return (
    <div style={{ border: "1px dashed #ccc", padding: 12 }}>
      <p>
        new-dashboard: {String(value)} ({reason})
      </p>
      <button onClick={ctl.enable}>Enable</button>
      <button onClick={ctl.disable}>Disable</button>
      <button onClick={ctl.remove}>Remove Override</button>
    </div>
  );
}
