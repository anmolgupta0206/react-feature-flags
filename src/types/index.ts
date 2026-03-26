// ─── Flag Value Types ─────────────────────────────────────────────────────────

/** All possible values a feature flag can hold */
export type FlagValue = boolean | string | number | Record<string, unknown>;

/** A map of flag names to their values */
export type FlagMap = Record<string, FlagValue>;

// ─── Flag Definition ──────────────────────────────────────────────────────────

/** Rollout strategy: percentage of users who receive the flag as enabled */
export interface RolloutConfig {
  /** 0–100 inclusive. Deterministic: same userId always gets same result. */
  percentage: number;
  /** Seed for deterministic hashing. Defaults to flag name. */
  seed?: string;
}

/** Targeting rule: evaluates against user attributes */
export interface TargetingRule {
  /** User attribute key to evaluate */
  attribute: string;
  /** Operator for comparison */
  operator: "eq" | "neq" | "in" | "nin" | "gt" | "gte" | "lt" | "lte" | "contains" | "startsWith" | "endsWith";
  /** Value to compare against */
  value: FlagValue | FlagValue[];
}

/** A/B variant definition */
export interface Variant<T extends FlagValue = FlagValue> {
  /** Unique key for this variant */
  key: string;
  /** Value returned when this variant is active */
  value: T;
  /** Weight for this variant (relative, will be normalised). Default 1. */
  weight?: number;
}

/** Full flag definition with all configuration */
export interface FlagDefinition<T extends FlagValue = FlagValue> {
  /** Unique identifier for this flag */
  key: string;
  /** Default value when flag is off or conditions not met */
  defaultValue: T;
  /** Whether the flag is active at all */
  enabled: boolean;
  /** Optional description for documentation */
  description?: string;
  /** Rollout percentage config */
  rollout?: RolloutConfig;
  /** Targeting rules (ALL must match) */
  targeting?: TargetingRule[];
  /** A/B test variants. If present, overrides enabled/defaultValue. */
  variants?: Variant<T>[];
  /** Timestamp (ms) after which flag auto-disables */
  expiresAt?: number;
  /** Arbitrary metadata (e.g. JIRA ticket, owner) */
  metadata?: Record<string, unknown>;
}

// ─── User Context ─────────────────────────────────────────────────────────────

/** Context object describing the current user for targeting and rollout */
export interface UserContext {
  /** Unique user ID – used for deterministic rollout hashing */
  id: string;
  /** Arbitrary attributes for targeting rules */
  attributes?: Record<string, FlagValue>;
}

// ─── Evaluation Result ────────────────────────────────────────────────────────

/** Why the flag resolved to its value */
export type EvaluationReason =
  | "DEFAULT"          // flag disabled or not found
  | "ENABLED"          // flag enabled, no targeting/rollout
  | "TARGETING"        // targeting rules matched
  | "ROLLOUT"          // included in rollout percentage
  | "ROLLOUT_EXCLUDED" // excluded from rollout
  | "VARIANT"          // A/B variant assigned
  | "EXPIRED"          // flag passed expiresAt
  | "OVERRIDE";        // local override applied

/** Full result of evaluating a single flag */
export interface EvaluationResult<T extends FlagValue = FlagValue> {
  value: T;
  reason: EvaluationReason;
  /** Variant key if reason === 'VARIANT' */
  variantKey?: string;
  /** Whether the flag is considered "on" (value !== defaultValue) */
  isEnabled: boolean;
}

// ─── Remote Config ────────────────────────────────────────────────────────────

/** Options for remote config fetching */
export interface RemoteConfig {
  /** URL to fetch flag definitions from */
  url: string;
  /** Polling interval in ms. 0 = no polling (fetch once). Default: 0 */
  pollingInterval?: number;
  /** Extra headers (e.g. Authorization) */
  headers?: Record<string, string>;
  /** Request timeout in ms. Default: 5000 */
  timeout?: number;
  /** Transform raw response into FlagDefinition[]. Defaults to identity. */
  transform?: (raw: unknown) => FlagDefinition[];
  /** Called on successful refresh */
  onSuccess?: (flags: FlagDefinition[]) => void;
  /** Called on fetch error */
  onError?: (error: Error) => void;
}

// ─── Provider Config ──────────────────────────────────────────────────────────

/** Configuration for FeatureFlagProvider */
export interface ProviderConfig {
  /** Static flag definitions (merged with remote if provided) */
  flags?: FlagDefinition[];
  /** Remote fetching config */
  remote?: RemoteConfig;
  /** User context for targeting and rollout */
  user?: UserContext;
  /** Local overrides (highest priority, useful for testing) */
  overrides?: Partial<FlagMap>;
  /** Storage adapter for persistence across sessions */
  storage?: StorageAdapter;
  /** Log evaluation decisions in development. Default: false */
  debug?: boolean;
  /** Fallback flags used when remote fetch fails and no cache exists */
  fallbackFlags?: FlagDefinition[];
}

// ─── Storage Adapter ─────────────────────────────────────────────────────────

/** Pluggable storage interface - compatible with localStorage, AsyncStorage, MMKV */
export interface StorageAdapter {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => void | Promise<void>;
  removeItem: (key: string) => void | Promise<void>;
}

// ─── Context Type ─────────────────────────────────────────────────────────────

/** Internal context value exposed by FeatureFlagProvider */
export interface FeatureFlagContextValue {
  flags: FlagDefinition[];
  user: UserContext | undefined;
  overrides: Partial<FlagMap>;
  isLoading: boolean;
  lastUpdated: number | null;
  error: Error | null;
  /** Evaluate a flag by key */
  evaluate: <T extends FlagValue>(key: string, defaultValue: T) => EvaluationResult<T>;
  /** Programmatically set a local override */
  setOverride: (key: string, value: FlagValue) => void;
  /** Remove a local override */
  removeOverride: (key: string) => void;
  /** Clear all local overrides */
  clearOverrides: () => void;
  /** Update user context at runtime */
  setUser: (user: UserContext | undefined) => void;
  /** Trigger a manual remote refresh */
  refresh: () => Promise<void>;
}
