import { useCallback } from "react";
import { useFeatureFlagContext } from "../core/provider.js";
import type {
  EvaluationResult,
  FlagValue,
  UserContext,
} from "../types/index.js";

// ─── useFlag ──────────────────────────────────────────────────────────────────

/**
 * Evaluate a single feature flag.
 *
 * @param key          Flag key
 * @param defaultValue Fallback value if flag is disabled or not found
 * @returns Current flag value (typed)
 *
 * @example
 * const isEnabled = useFlag('new-checkout', false);
 * const theme = useFlag('ui-theme', 'light');
 */
export function useFlag<T extends FlagValue>(key: string, defaultValue: T): T {
  const { evaluate } = useFeatureFlagContext();
  return evaluate(key, defaultValue).value;
}

// ─── useFlagResult ────────────────────────────────────────────────────────────

/**
 * Like useFlag but returns the full EvaluationResult (value + reason + isEnabled + variantKey).
 *
 * @example
 * const { value, reason, isEnabled } = useFlagResult('dark-mode', false);
 */
export function useFlagResult<T extends FlagValue>(
  key: string,
  defaultValue: T
): EvaluationResult<T> {
  const { evaluate } = useFeatureFlagContext();
  return evaluate(key, defaultValue);
}

// ─── useFlags ─────────────────────────────────────────────────────────────────

/**
 * Evaluate multiple flags at once.
 *
 * @param keys Map of { flagKey: defaultValue }
 * @returns Map of { flagKey: resolvedValue }
 *
 * @example
 * const { 'new-ui': newUi, 'dark-mode': darkMode } = useFlags({
 *   'new-ui': false,
 *   'dark-mode': false,
 * });
 */
export function useFlags<T extends Record<string, FlagValue>>(
  keys: T
): { [K in keyof T]: T[K] } {
  const { evaluate } = useFeatureFlagContext();
  const result: Record<string, FlagValue> = {};
  for (const key of Object.keys(keys)) {
    result[key] = evaluate(key, keys[key] as FlagValue).value;
  }
  return result as { [K in keyof T]: T[K] };
}

// ─── useFlagVariant ───────────────────────────────────────────────────────────

/**
 * Get the current A/B variant key for a flag.
 * Returns null if the flag has no variants or is disabled.
 *
 * @example
 * const variant = useFlagVariant('checkout-button');
 * // variant === 'control' | 'treatment-a' | 'treatment-b' | null
 */
export function useFlagVariant(key: string): string | null {
  const { evaluate } = useFeatureFlagContext();
  const result = evaluate(key, false as FlagValue);
  return result.variantKey ?? null;
}

// ─── useFeatureFlagOverride ───────────────────────────────────────────────────

/**
 * Returns helpers to set/remove local overrides for a specific flag.
 * Useful in DevTools, Storybook, and test harnesses.
 *
 * @example
 * const { enable, disable, set, remove } = useFeatureFlagOverride('new-feature');
 */
export function useFeatureFlagOverride(key: string) {
  const { setOverride, removeOverride } = useFeatureFlagContext();

  const enable = useCallback(() => setOverride(key, true), [key, setOverride]);
  const disable = useCallback(() => setOverride(key, false), [key, setOverride]);
  const set = useCallback(
    (value: FlagValue) => setOverride(key, value),
    [key, setOverride]
  );
  const remove = useCallback(() => removeOverride(key), [key, removeOverride]);

  return { enable, disable, set, remove };
}

// ─── useFlagStatus ────────────────────────────────────────────────────────────

/**
 * Returns provider-level status information.
 * Useful for loading spinners, error boundaries, and last-updated indicators.
 *
 * @example
 * const { isLoading, error, lastUpdated } = useFlagStatus();
 */
export function useFlagStatus() {
  const { isLoading, error, lastUpdated } = useFeatureFlagContext();
  return { isLoading, error, lastUpdated };
}

// ─── useSetUser ───────────────────────────────────────────────────────────────

/**
 * Returns a callback to update the user context at runtime.
 * Re-evaluates all flags with the new user on next render.
 *
 * @example
 * const setUser = useSetUser();
 * setUser({ id: 'user-123', attributes: { plan: 'pro', country: 'IN' } });
 */
export function useSetUser(): (user: UserContext | undefined) => void {
  const { setUser } = useFeatureFlagContext();
  return setUser;
}

// ─── useRefreshFlags ─────────────────────────────────────────────────────────

/**
 * Returns a callback to manually trigger a remote refresh.
 *
 * @example
 * const refresh = useRefreshFlags();
 * await refresh();
 */
export function useRefreshFlags(): () => Promise<void> {
  const { refresh } = useFeatureFlagContext();
  return refresh;
}
