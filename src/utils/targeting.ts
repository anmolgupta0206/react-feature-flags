import type { FlagValue, TargetingRule, UserContext } from "../types/index.js";

/**
 * Evaluates a single targeting rule against the user context.
 * Returns true if the rule matches.
 */
export function evaluateRule(rule: TargetingRule, user: UserContext): boolean {
  const attrValue = user.attributes?.[rule.attribute];

  // Attribute must exist for any comparison except neq/nin
  if (attrValue === undefined) {
    return rule.operator === "neq" || rule.operator === "nin";
  }

  const ruleValue = rule.value;

  switch (rule.operator) {
    case "eq":
      return attrValue === ruleValue;

    case "neq":
      return attrValue !== ruleValue;

    case "in":
      return Array.isArray(ruleValue) && ruleValue.includes(attrValue as FlagValue);

    case "nin":
      return !Array.isArray(ruleValue) || !ruleValue.includes(attrValue as FlagValue);

    case "gt":
      return typeof attrValue === "number" && typeof ruleValue === "number" && attrValue > ruleValue;

    case "gte":
      return typeof attrValue === "number" && typeof ruleValue === "number" && attrValue >= ruleValue;

    case "lt":
      return typeof attrValue === "number" && typeof ruleValue === "number" && attrValue < ruleValue;

    case "lte":
      return typeof attrValue === "number" && typeof ruleValue === "number" && attrValue <= ruleValue;

    case "contains":
      return typeof attrValue === "string" && typeof ruleValue === "string" && attrValue.includes(ruleValue);

    case "startsWith":
      return typeof attrValue === "string" && typeof ruleValue === "string" && attrValue.startsWith(ruleValue);

    case "endsWith":
      return typeof attrValue === "string" && typeof ruleValue === "string" && attrValue.endsWith(ruleValue);

    default:
      return false;
  }
}

/**
 * Evaluates ALL targeting rules. Returns true only if every rule passes.
 */
export function evaluateAllRules(rules: TargetingRule[], user: UserContext): boolean {
  return rules.every((rule) => evaluateRule(rule, user));
}
