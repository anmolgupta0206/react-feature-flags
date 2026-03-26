import { assignVariant, hashToFloat, isInRollout } from "../src/utils/hash";
import { evaluateAllRules, evaluateRule } from "../src/utils/targeting";
import type { TargetingRule, UserContext } from "../src/types";

describe("utils/hash", () => {
  test("hashToFloat is deterministic and in range", () => {
    const a = hashToFloat("x");
    const b = hashToFloat("x");
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
    expect(b).toBe(a);
  });

  test("isInRollout handles 0% and 100%", () => {
    expect(isInRollout("u1", "f", 0)).toBe(false);
    expect(isInRollout("u1", "f", 100)).toBe(true);
  });

  test("assignVariant returns 0 when total weight <= 0", () => {
    expect(assignVariant("u1", "flag", [0, 0, 0])).toBe(0);
  });
});

describe("utils/targeting", () => {
  const user: UserContext = {
    id: "u",
    attributes: {
      plan: "pro",
      age: 20,
      country: "IN",
      tags: "alpha,beta",
    },
  };

  test("evaluateRule supports operators", () => {
    const cases: Array<[TargetingRule, boolean]> = [
      [{ attribute: "plan", operator: "eq", value: "pro" }, true],
      [{ attribute: "plan", operator: "neq", value: "free" }, true],
      [{ attribute: "country", operator: "in", value: ["IN", "US"] }, true],
      [{ attribute: "country", operator: "nin", value: ["US"] }, true],
      [{ attribute: "age", operator: "gt", value: 18 }, true],
      [{ attribute: "age", operator: "gte", value: 20 }, true],
      [{ attribute: "age", operator: "lt", value: 30 }, true],
      [{ attribute: "age", operator: "lte", value: 20 }, true],
      [{ attribute: "tags", operator: "contains", value: "alpha" }, true],
      [{ attribute: "tags", operator: "startsWith", value: "alpha" }, true],
      [{ attribute: "tags", operator: "endsWith", value: "beta" }, true],
    ];

    for (const [rule, expected] of cases) {
      expect(evaluateRule(rule, user)).toBe(expected);
    }
  });

  test("evaluateRule returns true for neq/nin when attribute missing", () => {
    expect(
      evaluateRule({ attribute: "missing", operator: "neq", value: "x" }, user)
    ).toBe(true);
    expect(
      evaluateRule({ attribute: "missing", operator: "nin", value: ["x"] }, user)
    ).toBe(true);
  });

  test("evaluateAllRules requires all rules to match", () => {
    expect(
      evaluateAllRules(
        [
          { attribute: "plan", operator: "eq", value: "pro" },
          { attribute: "age", operator: "gt", value: 18 },
        ],
        user
      )
    ).toBe(true);

    expect(
      evaluateAllRules(
        [
          { attribute: "plan", operator: "eq", value: "free" },
          { attribute: "age", operator: "gt", value: 18 },
        ],
        user
      )
    ).toBe(false);
  });
});

