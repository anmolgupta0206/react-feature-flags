import { evaluateFlag } from "../src/core/evaluator";
import type { FlagDefinition, UserContext } from "../src/types";

describe("evaluateFlag", () => {
  test("returns caller default when flag not found", () => {
    const res = evaluateFlag("missing", false, [], undefined, {});
    expect(res).toEqual({ value: false, reason: "DEFAULT", isEnabled: false });
  });

  test("local override wins over everything", () => {
    const flags: FlagDefinition[] = [
      { key: "a", enabled: false, defaultValue: true },
    ];
    const res = evaluateFlag("a", false, flags, undefined, { a: true });
    expect(res.value).toBe(true);
    expect(res.reason).toBe("OVERRIDE");
    expect(res.isEnabled).toBe(true);
  });

  test("expired flag returns caller default with EXPIRED", () => {
    const flags: FlagDefinition[] = [
      { key: "exp", enabled: true, defaultValue: true, expiresAt: Date.now() - 10 },
    ];
    const res = evaluateFlag("exp", false, flags, undefined, {});
    expect(res).toEqual({ value: false, reason: "EXPIRED", isEnabled: false });
  });

  test("disabled flag returns caller default", () => {
    const flags: FlagDefinition[] = [{ key: "a", enabled: false, defaultValue: true }];
    const res = evaluateFlag("a", false, flags, undefined, {});
    expect(res).toEqual({ value: false, reason: "DEFAULT", isEnabled: false });
  });

  test("simple enabled flag returns flag value", () => {
    const flags: FlagDefinition[] = [{ key: "a", enabled: true, defaultValue: true }];
    const res = evaluateFlag("a", false, flags, undefined, {});
    expect(res).toEqual({ value: true, reason: "ENABLED", isEnabled: true });
  });

  test("targeting requires user; matched targeting enables", () => {
    const flags: FlagDefinition[] = [
      {
        key: "t",
        enabled: true,
        defaultValue: true,
        targeting: [{ attribute: "plan", operator: "eq", value: "pro" }],
      },
    ];

    const noUser = evaluateFlag("t", false, flags, undefined, {});
    expect(noUser).toEqual({ value: false, reason: "DEFAULT", isEnabled: false });

    const user: UserContext = { id: "u1", attributes: { plan: "pro" } };
    const yesUser = evaluateFlag("t", false, flags, user, {});
    expect(yesUser).toEqual({ value: true, reason: "TARGETING", isEnabled: true });
  });

  test("rollout excluded returns caller default; included returns flag value", () => {
    const base: Omit<FlagDefinition<boolean>, "rollout"> = {
      key: "r",
      enabled: true,
      defaultValue: true,
    };
    const user: UserContext = { id: "user-123" };

    const excluded = evaluateFlag("r", false, [{ ...base, rollout: { percentage: 0 } }], user, {});
    expect(excluded).toEqual({ value: false, reason: "ROLLOUT_EXCLUDED", isEnabled: false });

    const included = evaluateFlag("r", false, [{ ...base, rollout: { percentage: 100 } }], user, {});
    expect(included).toEqual({ value: true, reason: "ROLLOUT", isEnabled: true });
  });

  test("variants return deterministic value + variantKey", () => {
    const flags: FlagDefinition[] = [
      {
        key: "v",
        enabled: true,
        defaultValue: "control",
        variants: [
          { key: "control", value: "control", weight: 1 },
          { key: "treatment", value: "treatment", weight: 1 },
        ],
      },
    ];

    const user: UserContext = { id: "user-1" };
    const a = evaluateFlag("v", "fallback", flags, user, {});
    const b = evaluateFlag("v", "fallback", flags, user, {});

    expect(a.reason).toBe("VARIANT");
    expect(a.variantKey === "control" || a.variantKey === "treatment").toBe(true);
    expect(b).toEqual(a);
  });
});

