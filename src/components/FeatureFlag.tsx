"use client";

import React from "react";
import { useFeatureFlagContext } from "../core/provider.js";
import type { FlagValue } from "../types/index.js";

// ─── <FeatureFlag> ────────────────────────────────────────────────────────────

export interface FeatureFlagProps {
  /** Flag key to evaluate */
  name: string;
  /** Rendered when flag is enabled (boolean true or non-default value) */
  children: React.ReactNode;
  /** Rendered when flag is disabled. Default: null */
  fallback?: React.ReactNode;
  /** Custom default value for evaluation (default: false) */
  defaultValue?: FlagValue;
  /** If true, renders children only when flag value strictly equals this */
  whenValue?: FlagValue;
}

/**
 * Declarative feature flag component.
 *
 * @example
 * <FeatureFlag name="new-dashboard">
 *   <NewDashboard />
 * </FeatureFlag>
 *
 * @example – with fallback
 * <FeatureFlag name="new-dashboard" fallback={<OldDashboard />}>
 *   <NewDashboard />
 * </FeatureFlag>
 *
 * @example – match specific value
 * <FeatureFlag name="ui-theme" whenValue="dark">
 *   <DarkThemeStyles />
 * </FeatureFlag>
 */
export function FeatureFlag({
  name,
  children,
  fallback = null,
  defaultValue = false,
  whenValue,
}: FeatureFlagProps): React.JSX.Element {
  const { evaluate } = useFeatureFlagContext();
  const result = evaluate(name, defaultValue);

  const show =
    whenValue !== undefined
      ? result.value === whenValue
      : result.isEnabled;

  return <>{show ? children : fallback}</>;
}

// ─── withFeatureFlag HOC ──────────────────────────────────────────────────────

export interface WithFeatureFlagOptions {
  /** Flag key */
  flagKey: string;
  /** Component to render when flag is disabled */
  fallback?: React.ComponentType;
  /** Default value for evaluation */
  defaultValue?: FlagValue;
}

/**
 * Higher-order component for class component compat and easier wrapping.
 *
 * @example
 * const ProtectedPage = withFeatureFlag(MyPage, {
 *   flagKey: 'beta-access',
 *   fallback: AccessDenied,
 * });
 */
export function withFeatureFlag<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  options: WithFeatureFlagOptions
): React.ComponentType<P> {
  const { flagKey, fallback: Fallback, defaultValue = false } = options;
  const displayName = WrappedComponent.displayName ?? WrappedComponent.name ?? "Component";

  function WithFeatureFlagWrapper(props: P): React.JSX.Element {
    const { evaluate } = useFeatureFlagContext();
    const result = evaluate(flagKey, defaultValue);

    if (!result.isEnabled) {
      return Fallback ? <Fallback /> : <></>;
    }

    return <WrappedComponent {...props} />;
  }

  WithFeatureFlagWrapper.displayName = `withFeatureFlag(${displayName})`;
  return WithFeatureFlagWrapper;
}
