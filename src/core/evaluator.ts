import type {
  EvaluationResult,
  FlagDefinition,
  FlagMap,
  FlagValue,
  UserContext,
} from "../types/index.js";
import { isInRollout, assignVariant } from "../utils/hash.js";
import { evaluateAllRules } from "../utils/targeting.js";

/**
 * Core evaluation function. Stateless, pure, fully deterministic.
 *
 * Priority order (highest → lowest):
 *   1. Local overrides
 *   2. Flag not found → DEFAULT
 *   3. Flag expired → DEFAULT
 *   4. Flag disabled → DEFAULT
 *   5. A/B variants (if configured)
 *   6. Targeting rules (if configured)
 *   7. Rollout percentage (if configured)
 *   8. ENABLED (simple on/off)
 */
export function evaluateFlag<T extends FlagValue>(
  key: string,
  defaultValue: T,
  flags: FlagDefinition[],
  user: UserContext | undefined,
  overrides: Partial<FlagMap>
): EvaluationResult<T> {
  // 1. Local override (highest priority)
  if (Object.prototype.hasOwnProperty.call(overrides, key)) {
    const overrideValue = overrides[key] as T;
    return {
      value: overrideValue,
      reason: "OVERRIDE",
      isEnabled: overrideValue !== defaultValue,
    };
  }

  // 2. Find flag definition
  const flag = flags.find((f) => f.key === key) as FlagDefinition<T> | undefined;
  if (!flag) {
    return { value: defaultValue, reason: "DEFAULT", isEnabled: false };
  }

  // 3. Expiry check
  if (flag.expiresAt !== undefined && Date.now() > flag.expiresAt) {
    return { value: defaultValue, reason: "EXPIRED", isEnabled: false };
  }

  // 4. Disabled
  if (!flag.enabled) {
    return { value: defaultValue, reason: "DEFAULT", isEnabled: false };
  }

  // 5. A/B variants
  if (flag.variants && flag.variants.length > 0) {
    const weights = flag.variants.map((v) => v.weight ?? 1);
    const userId = user?.id ?? "anonymous";
    const idx = assignVariant(userId, flag.key, weights);
    const variant = flag.variants[idx]!;
    return {
      value: variant.value as T,
      reason: "VARIANT",
      variantKey: variant.key,
      isEnabled: variant.value !== flag.defaultValue,
    };
  }

  // 6. Targeting rules (ALL must match)
  if (flag.targeting && flag.targeting.length > 0) {
    if (!user) {
      return { value: defaultValue, reason: "DEFAULT", isEnabled: false };
    }
    const matched = evaluateAllRules(flag.targeting, user);
    if (!matched) {
      return { value: defaultValue, reason: "DEFAULT", isEnabled: false };
    }
    return {
      value: flag.defaultValue,
      reason: "TARGETING",
      isEnabled: flag.defaultValue !== defaultValue,
    };
  }

  // 7. Rollout percentage
  if (flag.rollout !== undefined) {
    const userId = user?.id ?? "anonymous";
    const seed = flag.rollout.seed ?? flag.key;
    const included = isInRollout(userId, seed, flag.rollout.percentage);
    if (!included) {
      return { value: defaultValue, reason: "ROLLOUT_EXCLUDED", isEnabled: false };
    }
    return {
      value: flag.defaultValue,
      reason: "ROLLOUT",
      isEnabled: flag.defaultValue !== defaultValue,
    };
  }

  // 8. Simple enabled flag
  return {
    value: flag.defaultValue,
    reason: "ENABLED",
    isEnabled: flag.defaultValue !== defaultValue,
  };
}
