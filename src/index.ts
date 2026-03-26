// ─── Provider ─────────────────────────────────────────────────────────────────
export { FeatureFlagProvider, useFeatureFlagContext } from "./core/provider.js";
export type { FeatureFlagProviderProps } from "./core/provider.js";

// ─── Hooks ────────────────────────────────────────────────────────────────────
export {
  useFlag,
  useFlagResult,
  useFlags,
  useFlagVariant,
  useFeatureFlagOverride,
  useFlagStatus,
  useSetUser,
  useRefreshFlags,
} from "./hooks/index.js";

// ─── Components ───────────────────────────────────────────────────────────────
export { FeatureFlag, withFeatureFlag } from "./components/FeatureFlag.js";
export type { FeatureFlagProps, WithFeatureFlagOptions } from "./components/FeatureFlag.js";

// ─── Core (for advanced usage) ────────────────────────────────────────────────
export { evaluateFlag } from "./core/evaluator.js";

// ─── Types ────────────────────────────────────────────────────────────────────
export type {
  FlagValue,
  FlagMap,
  FlagDefinition,
  RolloutConfig,
  TargetingRule,
  Variant,
  UserContext,
  EvaluationResult,
  EvaluationReason,
  RemoteConfig,
  ProviderConfig,
  StorageAdapter,
  FeatureFlagContextValue,
} from "./types/index.js";
