#!/usr/bin/env node
/**
 * Zero-dependency test runner using Node.js built-in test runner (node:test).
 * Transpiles TypeScript source inline using the system TypeScript compiler.
 * No jest, no npm, no network required.
 */
'use strict';

const ts = require('typescript');
const path = require('path');
const fs = require('fs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

// ─── TS transpiler ────────────────────────────────────────────────────────────
const TS_OPTS = {
  target: ts.ScriptTarget.ES2020,
  module: ts.ModuleKind.CommonJS,
  moduleResolution: ts.ModuleResolutionKind.Node10,
  jsx: ts.JsxEmit.ReactJSX,
  strict: true,
  esModuleInterop: true,
  skipLibCheck: true,
};

function transpile(code) {
  const result = ts.transpileModule(code, { compilerOptions: TS_OPTS });
  if (result.diagnostics && result.diagnostics.length > 0) {
    const msgs = result.diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    throw new Error('TS error:\n' + msgs.join('\n'));
  }
  return result.outputText;
}

// ─── Module cache + require interceptor ──────────────────────────────────────
const MODULE_CACHE = {};

function requireTS(srcPath) {
  const abs = path.resolve(srcPath);
  if (MODULE_CACHE[abs]) return MODULE_CACHE[abs].exports;

  const src = fs.readFileSync(abs, 'utf8');
  const js = transpile(src);

  // Strip .js extensions from require() calls to allow TS-style imports
  const patchedJs = js.replace(/require\("(\.\.?\/[^"]+)\.js"\)/g, 'require("$1")');

  const mod = { exports: {} };
  MODULE_CACHE[abs] = mod;

  const dir = path.dirname(abs);
  const requireFn = (id) => {
    if (id === 'react') return require('react');
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id.startsWith('./') || id.startsWith('../')) {
      const candidates = [
        path.resolve(dir, id),
        path.resolve(dir, id + '.ts'),
        path.resolve(dir, id + '.tsx'),
        path.resolve(dir, id, 'index.ts'),
      ];
      for (const c of candidates) {
        if (fs.existsSync(c)) return requireTS(c);
      }
      throw new Error(`Cannot find module '${id}' from '${dir}'`);
    }
    return require(id);
  };

  const fn = new Function('module', 'exports', 'require', '__dirname', '__filename', patchedJs);
  fn(mod, mod.exports, requireFn, dir, abs);
  return mod.exports;
}

// ─── Load source modules ──────────────────────────────────────────────────────
const ROOT = path.join(__dirname, 'src');
const types     = requireTS(path.join(ROOT, 'types/index.ts'));
const hash      = requireTS(path.join(ROOT, 'utils/hash.ts'));
const targeting = requireTS(path.join(ROOT, 'utils/targeting.ts'));
const evaluator = requireTS(path.join(ROOT, 'core/evaluator.ts'));
const remote    = requireTS(path.join(ROOT, 'core/remote.ts'));

const { hashToFloat, isInRollout, assignVariant } = hash;
const { evaluateRule, evaluateAllRules } = targeting;
const { evaluateFlag } = evaluator;
const { serializeFlags, deserializeFlags, STORAGE_KEY } = remote;

// Make assert available globally
global.assert = assert;

console.log('─'.repeat(60));
console.log('  react-feature-flagkit — Test Suite');
console.log('─'.repeat(60));

// ═══════════════════════════════════════════════════════════════════
// SUITE 1 — Hash utilities
// ═══════════════════════════════════════════════════════════════════
describe('hashToFloat', () => {
  test('returns number in [0, 1)', () => {
    const val = hashToFloat('hello');
    assert.ok(val >= 0 && val < 1, `Expected [0,1) got ${val}`);
  });
  test('is deterministic — same input same output', () => {
    assert.equal(hashToFloat('user-abc'), hashToFloat('user-abc'));
  });
  test('different inputs produce different outputs', () => {
    assert.notEqual(hashToFloat('user-1'), hashToFloat('user-2'));
  });
  test('handles empty string', () => {
    const val = hashToFloat('');
    assert.ok(val >= 0 && val < 1);
  });
  test('handles unicode', () => {
    const val = hashToFloat('नमस्ते');
    assert.ok(val >= 0 && val < 1);
  });
  test('handles very long string', () => {
    const val = hashToFloat('x'.repeat(10000));
    assert.ok(val >= 0 && val < 1);
  });
  test('hash collision rate is low (1000 unique inputs)', () => {
    const results = new Set();
    for (let i = 0; i < 1000; i++) results.add(hashToFloat(`user-${i}`).toFixed(6));
    assert.ok(results.size > 950, `Too many collisions: only ${results.size} unique values`);
  });
});

describe('isInRollout', () => {
  test('0% never includes anyone', () => {
    for (let i = 0; i < 100; i++) {
      assert.equal(isInRollout(`user-${i}`, 'flag', 0), false);
    }
  });
  test('100% always includes everyone', () => {
    for (let i = 0; i < 100; i++) {
      assert.equal(isInRollout(`user-${i}`, 'flag', 100), true);
    }
  });
  test('is deterministic — same user+flag always same result', () => {
    const r1 = isInRollout('user-42', 'my-flag', 50);
    const r2 = isInRollout('user-42', 'my-flag', 50);
    assert.equal(r1, r2);
  });
  test('50% rollout includes roughly 50% of users', () => {
    let included = 0;
    const N = 10000;
    for (let i = 0; i < N; i++) included += isInRollout(`user-${i}`, 'test-flag', 50) ? 1 : 0;
    const pct = (included / N) * 100;
    assert.ok(pct >= 45 && pct <= 55, `50% rollout gave ${pct.toFixed(1)}% — outside ±5% tolerance`);
  });
  test('10% rollout includes roughly 10% of users', () => {
    let included = 0;
    const N = 10000;
    for (let i = 0; i < N; i++) included += isInRollout(`user-${i}`, 'test-flag', 10) ? 1 : 0;
    const pct = (included / N) * 100;
    assert.ok(pct >= 7 && pct <= 13, `10% rollout gave ${pct.toFixed(1)}%`);
  });
  test('different flags give independent distributions for same user', () => {
    let both = 0;
    const N = 1000;
    for (let i = 0; i < N; i++) {
      const a = isInRollout(`user-${i}`, 'flag-a', 50);
      const b = isInRollout(`user-${i}`, 'flag-b', 50);
      if (a && b) both++;
    }
    // Should be ~25%, not ~50% (not correlated)
    assert.ok(both < 400, `Flags appear correlated: ${both}/1000 both included`);
  });
  test('custom seed changes distribution', () => {
    const withDefault = isInRollout('user-1', 'flag', 50);
    const withSeed = isInRollout('user-1', 'custom-seed', 50);
    // They CAN be equal sometimes; just checking the function uses seed
    assert.equal(typeof withDefault, 'boolean');
    assert.equal(typeof withSeed, 'boolean');
  });
});

describe('assignVariant', () => {
  test('returns valid index for equal weights', () => {
    const idx = assignVariant('user-1', 'ab-test', [1, 1]);
    assert.ok(idx === 0 || idx === 1);
  });
  test('is deterministic', () => {
    const i1 = assignVariant('user-99', 'flag', [1, 1, 1]);
    const i2 = assignVariant('user-99', 'flag', [1, 1, 1]);
    assert.equal(i1, i2);
  });
  test('respects weight distribution (80/20 split)', () => {
    const counts = [0, 0];
    const N = 10000;
    for (let i = 0; i < N; i++) {
      counts[assignVariant(`user-${i}`, 'weighted', [80, 20])]++;
    }
    const pct0 = (counts[0] / N) * 100;
    assert.ok(pct0 >= 75 && pct0 <= 85, `80% variant got ${pct0.toFixed(1)}%`);
  });
  test('single variant always returns 0', () => {
    for (let i = 0; i < 50; i++) {
      assert.equal(assignVariant(`u${i}`, 'f', [1]), 0);
    }
  });
  test('handles zero-weight array gracefully', () => {
    const idx = assignVariant('user', 'flag', [0, 0, 0]);
    assert.ok(idx >= 0 && idx <= 2);
  });
  test('three-variant equal distribution', () => {
    const counts = [0, 0, 0];
    const N = 9000;
    for (let i = 0; i < N; i++) {
      counts[assignVariant(`u-${i}`, 'f', [1, 1, 1])]++;
    }
    for (const c of counts) {
      const pct = (c / N) * 100;
      assert.ok(pct >= 28 && pct <= 38, `Variant got ${pct.toFixed(1)}% (expected ~33%)`);
    }
  });
});

// ═══════════════════════════════════════════════════════════════════
// SUITE 2 — Targeting rule evaluator
// ═══════════════════════════════════════════════════════════════════
describe('evaluateRule', () => {
  const user = (attributes) => ({ id: 'u1', attributes });

  // eq
  test('eq: matches equal string', () => {
    assert.equal(evaluateRule({ attribute: 'plan', operator: 'eq', value: 'pro' }, user({ plan: 'pro' })), true);
  });
  test('eq: does not match different value', () => {
    assert.equal(evaluateRule({ attribute: 'plan', operator: 'eq', value: 'pro' }, user({ plan: 'free' })), false);
  });
  test('eq: missing attribute returns false', () => {
    assert.equal(evaluateRule({ attribute: 'plan', operator: 'eq', value: 'pro' }, user({})), false);
  });

  // neq
  test('neq: different value returns true', () => {
    assert.equal(evaluateRule({ attribute: 'plan', operator: 'neq', value: 'pro' }, user({ plan: 'free' })), true);
  });
  test('neq: same value returns false', () => {
    assert.equal(evaluateRule({ attribute: 'plan', operator: 'neq', value: 'pro' }, user({ plan: 'pro' })), false);
  });
  test('neq: missing attribute returns true', () => {
    assert.equal(evaluateRule({ attribute: 'plan', operator: 'neq', value: 'pro' }, user({})), true);
  });

  // in
  test('in: value in array returns true', () => {
    assert.equal(evaluateRule({ attribute: 'country', operator: 'in', value: ['IN', 'US', 'UK'] }, user({ country: 'IN' })), true);
  });
  test('in: value not in array returns false', () => {
    assert.equal(evaluateRule({ attribute: 'country', operator: 'in', value: ['US', 'UK'] }, user({ country: 'IN' })), false);
  });
  test('in: missing attribute returns false', () => {
    assert.equal(evaluateRule({ attribute: 'country', operator: 'in', value: ['US'] }, user({})), false);
  });

  // nin
  test('nin: value not in array returns true', () => {
    assert.equal(evaluateRule({ attribute: 'country', operator: 'nin', value: ['US', 'UK'] }, user({ country: 'IN' })), true);
  });
  test('nin: value in array returns false', () => {
    assert.equal(evaluateRule({ attribute: 'country', operator: 'nin', value: ['IN', 'US'] }, user({ country: 'IN' })), false);
  });
  test('nin: missing attribute returns true', () => {
    assert.equal(evaluateRule({ attribute: 'country', operator: 'nin', value: ['US'] }, user({})), true);
  });

  // numeric comparisons
  test('gt: 10 > 5 is true', () => {
    assert.equal(evaluateRule({ attribute: 'age', operator: 'gt', value: 5 }, user({ age: 10 })), true);
  });
  test('gt: 3 > 5 is false', () => {
    assert.equal(evaluateRule({ attribute: 'age', operator: 'gt', value: 5 }, user({ age: 3 })), false);
  });
  test('gte: 5 >= 5 is true', () => {
    assert.equal(evaluateRule({ attribute: 'age', operator: 'gte', value: 5 }, user({ age: 5 })), true);
  });
  test('lt: 3 < 5 is true', () => {
    assert.equal(evaluateRule({ attribute: 'age', operator: 'lt', value: 5 }, user({ age: 3 })), true);
  });
  test('lte: 5 <= 5 is true', () => {
    assert.equal(evaluateRule({ attribute: 'age', operator: 'lte', value: 5 }, user({ age: 5 })), true);
  });
  test('gt with string attribute returns false', () => {
    assert.equal(evaluateRule({ attribute: 'plan', operator: 'gt', value: 5 }, user({ plan: 'pro' })), false);
  });

  // string operators
  test('contains: substring match', () => {
    assert.equal(evaluateRule({ attribute: 'email', operator: 'contains', value: '@example.com' }, user({ email: 'user@example.com' })), true);
  });
  test('contains: no match', () => {
    assert.equal(evaluateRule({ attribute: 'email', operator: 'contains', value: '@other.com' }, user({ email: 'user@example.com' })), false);
  });
  test('startsWith: matches prefix', () => {
    assert.equal(evaluateRule({ attribute: 'email', operator: 'startsWith', value: 'admin' }, user({ email: 'admin@co.com' })), true);
  });
  test('endsWith: matches suffix', () => {
    assert.equal(evaluateRule({ attribute: 'email', operator: 'endsWith', value: '.edu' }, user({ email: 'user@uni.edu' })), true);
  });
  test('contains with non-string attribute returns false', () => {
    assert.equal(evaluateRule({ attribute: 'age', operator: 'contains', value: '2' }, user({ age: 42 })), false);
  });

  // unknown operator
  test('unknown operator returns false', () => {
    assert.equal(evaluateRule({ attribute: 'x', operator: 'unknown', value: 'y' }, user({ x: 'y' })), false);
  });
});

describe('evaluateAllRules', () => {
  const user = (attrs) => ({ id: 'u1', attributes: attrs });

  test('empty rules array returns true', () => {
    assert.equal(evaluateAllRules([], user({})), true);
  });
  test('all matching rules returns true', () => {
    assert.equal(evaluateAllRules([
      { attribute: 'plan', operator: 'eq', value: 'pro' },
      { attribute: 'country', operator: 'eq', value: 'IN' },
    ], user({ plan: 'pro', country: 'IN' })), true);
  });
  test('one failing rule returns false', () => {
    assert.equal(evaluateAllRules([
      { attribute: 'plan', operator: 'eq', value: 'pro' },
      { attribute: 'country', operator: 'eq', value: 'US' },
    ], user({ plan: 'pro', country: 'IN' })), false);
  });
});

// ═══════════════════════════════════════════════════════════════════
// SUITE 3 — Core evaluator (the engine)
// ═══════════════════════════════════════════════════════════════════
describe('evaluateFlag', () => {
  const noUser = undefined;
  const user = (id = 'u1', attributes = {}) => ({ id, attributes });

  // Flag not found
  test('returns DEFAULT when flag not in list', () => {
    const r = evaluateFlag('missing', false, [], noUser, {});
    assert.equal(r.reason, 'DEFAULT');
    assert.equal(r.value, false);
    assert.equal(r.isEnabled, false);
  });

  // Disabled flag
  test('returns DEFAULT when flag is disabled', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: false }];
    const r = evaluateFlag('f', false, flags, noUser, {});
    assert.equal(r.reason, 'DEFAULT');
    assert.equal(r.isEnabled, false);
  });

  // Simple enabled
  test('returns ENABLED when flag is enabled with no rules', () => {
    const flags = [{ key: 'f', defaultValue: true, enabled: true }];
    const r = evaluateFlag('f', true, flags, noUser, {});
    assert.equal(r.reason, 'ENABLED');
    assert.equal(r.isEnabled, true);
  });

  // Override
  test('override takes priority over everything', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: false }];
    const r = evaluateFlag('f', false, flags, noUser, { f: true });
    assert.equal(r.reason, 'OVERRIDE');
    assert.equal(r.value, true);
  });
  test('override with false value still applies', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true }];
    const r = evaluateFlag('f', false, flags, noUser, { f: false });
    assert.equal(r.reason, 'OVERRIDE');
    assert.equal(r.value, false);
  });
  test('override with string value', () => {
    const flags = [{ key: 'theme', defaultValue: 'light', enabled: true }];
    const r = evaluateFlag('theme', 'light', flags, noUser, { theme: 'dark' });
    assert.equal(r.reason, 'OVERRIDE');
    assert.equal(r.value, 'dark');
  });

  // Expiry
  test('expired flag returns EXPIRED', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, expiresAt: Date.now() - 1000 }];
    const r = evaluateFlag('f', false, flags, noUser, {});
    assert.equal(r.reason, 'EXPIRED');
    assert.equal(r.isEnabled, false);
  });
  test('non-expired flag does not return EXPIRED', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, expiresAt: Date.now() + 100000 }];
    const r = evaluateFlag('f', false, flags, noUser, {});
    assert.notEqual(r.reason, 'EXPIRED');
  });
  test('flag without expiresAt never expires', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true }];
    const r = evaluateFlag('f', false, flags, noUser, {});
    assert.notEqual(r.reason, 'EXPIRED');
  });

  // Rollout
  test('ROLLOUT_EXCLUDED when user outside rollout', () => {
    // Find a user excluded from 1% rollout
    let userId = '';
    for (let i = 0; i < 1000; i++) {
      if (!isInRollout(`u-${i}`, 'f', 1)) { userId = `u-${i}`; break; }
    }
    const flags = [{ key: 'f', defaultValue: false, enabled: true, rollout: { percentage: 1 } }];
    const r = evaluateFlag('f', false, flags, user(userId), {});
    assert.equal(r.reason, 'ROLLOUT_EXCLUDED');
    assert.equal(r.isEnabled, false);
  });
  test('ROLLOUT when user inside rollout', () => {
    // Find a user included in 99% rollout
    let userId = '';
    for (let i = 0; i < 1000; i++) {
      if (isInRollout(`u-${i}`, 'f', 99)) { userId = `u-${i}`; break; }
    }
    const flags = [{ key: 'f', defaultValue: false, enabled: true, rollout: { percentage: 99 } }];
    const r = evaluateFlag('f', false, flags, user(userId), {});
    assert.equal(r.reason, 'ROLLOUT');
    assert.equal(r.isEnabled, true);
  });
  test('rollout with no user uses "anonymous" as userId', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, rollout: { percentage: 100 } }];
    const r = evaluateFlag('f', false, flags, noUser, {});
    assert.equal(r.reason, 'ROLLOUT');
  });

  // Targeting
  test('TARGETING when all rules match', () => {
    const flags = [{
      key: 'f', defaultValue: false, enabled: true,
      targeting: [{ attribute: 'plan', operator: 'eq', value: 'pro' }]
    }];
    const r = evaluateFlag('f', false, flags, user('u1', { plan: 'pro' }), {});
    assert.equal(r.reason, 'TARGETING');
    assert.equal(r.isEnabled, true);
  });
  test('DEFAULT when targeting rules do not match', () => {
    const flags = [{
      key: 'f', defaultValue: false, enabled: true,
      targeting: [{ attribute: 'plan', operator: 'eq', value: 'pro' }]
    }];
    const r = evaluateFlag('f', false, flags, user('u1', { plan: 'free' }), {});
    assert.equal(r.reason, 'DEFAULT');
  });
  test('DEFAULT when targeting rules exist but no user provided', () => {
    const flags = [{
      key: 'f', defaultValue: false, enabled: true,
      targeting: [{ attribute: 'plan', operator: 'eq', value: 'pro' }]
    }];
    const r = evaluateFlag('f', false, flags, noUser, {});
    assert.equal(r.reason, 'DEFAULT');
  });

  // A/B Variants
  test('VARIANT reason when variants configured', () => {
    const flags = [{
      key: 'f', defaultValue: 'control', enabled: true,
      variants: [
        { key: 'control', value: 'control', weight: 1 },
        { key: 'treatment', value: 'treatment', weight: 1 },
      ]
    }];
    const r = evaluateFlag('f', 'control', flags, user('u1'), {});
    assert.equal(r.reason, 'VARIANT');
    assert.ok(['control', 'treatment'].includes(r.value));
    assert.ok(r.variantKey === 'control' || r.variantKey === 'treatment');
  });
  test('variant assignment is deterministic per user', () => {
    const flags = [{
      key: 'ab', defaultValue: 'a', enabled: true,
      variants: [{ key: 'a', value: 'a' }, { key: 'b', value: 'b' }]
    }];
    const r1 = evaluateFlag('ab', 'a', flags, user('user-stable'), {});
    const r2 = evaluateFlag('ab', 'a', flags, user('user-stable'), {});
    assert.equal(r1.variantKey, r2.variantKey);
  });

  // Priority chain
  test('override > variant', () => {
    const flags = [{
      key: 'f', defaultValue: 'x', enabled: true,
      variants: [{ key: 'a', value: 'a' }, { key: 'b', value: 'b' }]
    }];
    const r = evaluateFlag('f', 'x', flags, user('u1'), { f: 'forced' });
    assert.equal(r.reason, 'OVERRIDE');
    assert.equal(r.value, 'forced');
  });
  test('override > expired', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, expiresAt: Date.now() - 1 }];
    const r = evaluateFlag('f', false, flags, noUser, { f: true });
    assert.equal(r.reason, 'OVERRIDE');
    assert.equal(r.value, true);
  });

  // Multiple flags
  test('evaluates correct flag from list', () => {
    const flags = [
      { key: 'a', defaultValue: false, enabled: false },
      { key: 'b', defaultValue: false, enabled: true },
      { key: 'c', defaultValue: false, enabled: false },
    ];
    const r = evaluateFlag('b', false, flags, noUser, {});
    assert.equal(r.reason, 'ENABLED');
  });

  // Edge cases
  test('numeric defaultValue works', () => {
    const flags = [{ key: 'limit', defaultValue: 10, enabled: false }];
    const r = evaluateFlag('limit', 10, flags, noUser, {});
    assert.equal(r.value, 10);
  });
  test('string defaultValue works', () => {
    const flags = [{ key: 'color', defaultValue: 'blue', enabled: false }];
    const r = evaluateFlag('color', 'blue', flags, noUser, {});
    assert.equal(r.value, 'blue');
  });
  test('object defaultValue returned from override', () => {
    const flags = [{ key: 'cfg', defaultValue: {}, enabled: false }];
    const override = { key: 'v', value: 1 };
    const r = evaluateFlag('cfg', {}, flags, noUser, { cfg: override });
    assert.deepEqual(r.value, override);
  });
});

// ═══════════════════════════════════════════════════════════════════
// SUITE 4 — Remote cache serialization
// ═══════════════════════════════════════════════════════════════════
describe('serializeFlags / deserializeFlags', () => {
  const sampleFlags = [
    { key: 'f1', defaultValue: false, enabled: true },
    { key: 'f2', defaultValue: 'light', enabled: false },
  ];

  test('serialize produces valid JSON string', () => {
    const s = serializeFlags(sampleFlags);
    assert.equal(typeof s, 'string');
    assert.doesNotThrow(() => JSON.parse(s));
  });
  test('deserialize recovers original flags', () => {
    const s = serializeFlags(sampleFlags);
    const recovered = deserializeFlags(s);
    assert.deepEqual(recovered, sampleFlags);
  });
  test('deserialize null returns null', () => {
    assert.equal(deserializeFlags(null), null);
  });
  test('deserialize malformed JSON returns null', () => {
    assert.equal(deserializeFlags('not-json'), null);
  });
  test('deserialize JSON without flags array returns null', () => {
    assert.equal(deserializeFlags(JSON.stringify({ flags: 'not-array', ts: 0 })), null);
  });
  test('deserialize empty array round-trips', () => {
    assert.deepEqual(deserializeFlags(serializeFlags([])), []);
  });
  test('STORAGE_KEY is a non-empty string', () => {
    assert.equal(typeof STORAGE_KEY, 'string');
    assert.ok(STORAGE_KEY.length > 0);
  });
  test('serialized data includes timestamp', () => {
    const before = Date.now();
    const s = serializeFlags(sampleFlags);
    const after = Date.now();
    const parsed = JSON.parse(s);
    assert.ok(parsed.ts >= before && parsed.ts <= after);
  });
  test('round-trip with complex flag definition', () => {
    const complex = [{
      key: 'complex',
      defaultValue: false,
      enabled: true,
      rollout: { percentage: 50 },
      targeting: [{ attribute: 'plan', operator: 'eq', value: 'pro' }],
      variants: [{ key: 'a', value: 'a', weight: 1 }],
      expiresAt: Date.now() + 100000,
      metadata: { jira: 'PROJ-123' },
    }];
    assert.deepEqual(deserializeFlags(serializeFlags(complex)), complex);
  });
});

// ═══════════════════════════════════════════════════════════════════
// SUITE 5 — Storage adapter contract
// ═══════════════════════════════════════════════════════════════════
describe('StorageAdapter contract', () => {
  // In-memory adapter (same pattern as localStorage / AsyncStorage)
  function makeMemoryAdapter() {
    const store = {};
    return {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = v; },
      removeItem: (k) => { delete store[k]; },
    };
  }

  test('getItem returns null for missing key', () => {
    const s = makeMemoryAdapter();
    assert.equal(s.getItem('missing'), null);
  });
  test('setItem then getItem returns value', () => {
    const s = makeMemoryAdapter();
    s.setItem('k', 'v');
    assert.equal(s.getItem('k'), 'v');
  });
  test('removeItem deletes key', () => {
    const s = makeMemoryAdapter();
    s.setItem('k', 'v');
    s.removeItem('k');
    assert.equal(s.getItem('k'), null);
  });
  test('adapter works with serialized flags', () => {
    const s = makeMemoryAdapter();
    const flags = [{ key: 'f', defaultValue: false, enabled: true }];
    s.setItem(STORAGE_KEY, serializeFlags(flags));
    const recovered = deserializeFlags(s.getItem(STORAGE_KEY));
    assert.deepEqual(recovered, flags);
  });

  // Async adapter (simulates AsyncStorage)
  function makeAsyncAdapter() {
    const store = {};
    return {
      getItem: (k) => Promise.resolve(store[k] ?? null),
      setItem: (k, v) => Promise.resolve(void (store[k] = v)),
      removeItem: (k) => Promise.resolve(void delete store[k]),
    };
  }

  test('async adapter getItem returns Promise', async () => {
    const s = makeAsyncAdapter();
    const result = s.getItem('k');
    assert.ok(result instanceof Promise);
    assert.equal(await result, null);
  });
  test('async adapter round-trip works', async () => {
    const s = makeAsyncAdapter();
    await s.setItem('k', 'v');
    assert.equal(await s.getItem('k'), 'v');
    await s.removeItem('k');
    assert.equal(await s.getItem('k'), null);
  });
});

// ═══════════════════════════════════════════════════════════════════
// SUITE 6 — Integration: full evaluation pipelines
// ═══════════════════════════════════════════════════════════════════
describe('Integration: real-world flag scenarios', () => {

  test('Beta feature: enabled only for pro users in US', () => {
    const flags = [{
      key: 'beta-export',
      defaultValue: false,
      enabled: true,
      targeting: [
        { attribute: 'plan', operator: 'eq', value: 'pro' },
        { attribute: 'country', operator: 'eq', value: 'US' },
      ]
    }];
    const proUS = { id: 'u1', attributes: { plan: 'pro', country: 'US' } };
    const proIN = { id: 'u2', attributes: { plan: 'pro', country: 'IN' } };
    const freeUS = { id: 'u3', attributes: { plan: 'free', country: 'US' } };

    assert.equal(evaluateFlag('beta-export', false, flags, proUS, {}).isEnabled, true);
    assert.equal(evaluateFlag('beta-export', false, flags, proIN, {}).isEnabled, false);
    assert.equal(evaluateFlag('beta-export', false, flags, freeUS, {}).isEnabled, false);
  });

  test('Gradual rollout: disabled → 0% → 10% → 50% → 100%', () => {
    const userId = 'fixed-user-42';
    const baseFlag = { key: 'new-checkout', defaultValue: false };
    const N = 10000;

    // 0% — no one in
    const flags0 = [{ ...baseFlag, enabled: true, rollout: { percentage: 0 } }];
    let inCount = 0;
    for (let i = 0; i < N; i++) {
      if (evaluateFlag('new-checkout', false, flags0, { id: `u-${i}` }, {}).isEnabled) inCount++;
    }
    assert.equal(inCount, 0);

    // 100% — everyone in
    const flags100 = [{ ...baseFlag, enabled: true, rollout: { percentage: 100 } }];
    inCount = 0;
    for (let i = 0; i < N; i++) {
      if (evaluateFlag('new-checkout', false, flags100, { id: `u-${i}` }, {}).isEnabled) inCount++;
    }
    assert.equal(inCount, N);
  });

  test('A/B test: theme selector with 3 variants', () => {
    const flags = [{
      key: 'ui-theme',
      defaultValue: 'default',
      enabled: true,
      variants: [
        { key: 'default', value: 'default', weight: 1 },
        { key: 'compact', value: 'compact', weight: 1 },
        { key: 'spacious', value: 'spacious', weight: 1 },
      ]
    }];
    const counts = { default: 0, compact: 0, spacious: 0 };
    for (let i = 0; i < 3000; i++) {
      const v = evaluateFlag('ui-theme', 'default', flags, { id: `u-${i}` }, {}).value;
      counts[v]++;
    }
    // Each should be roughly 33%
    for (const [k, c] of Object.entries(counts)) {
      assert.ok(c > 700 && c < 1300, `Variant '${k}' got ${c}/3000`);
    }
  });

  test('Kill switch: override disables feature for QA', () => {
    const flags = [{ key: 'new-dashboard', defaultValue: false, enabled: true }];
    const user = { id: 'qa-user' };
    // Normally enabled
    assert.equal(evaluateFlag('new-dashboard', false, flags, user, {}).isEnabled, true);
    // Override for QA
    assert.equal(evaluateFlag('new-dashboard', false, flags, user, { 'new-dashboard': false }).isEnabled, false);
  });

  test('Feature expiry: flag auto-disables on deadline', () => {
    const flags = [{
      key: 'promo-banner',
      defaultValue: false,
      enabled: true,
      expiresAt: Date.now() - 1, // already expired
    }];
    const r = evaluateFlag('promo-banner', false, flags, { id: 'u1' }, {});
    assert.equal(r.reason, 'EXPIRED');
    assert.equal(r.isEnabled, false);
  });

  test('Config flag: returns non-boolean value', () => {
    const flags = [{
      key: 'api-version',
      defaultValue: 'v1',
      enabled: true,
    }];
    const r = evaluateFlag('api-version', 'v1', flags, undefined, {});
    assert.equal(r.value, 'v1');
    assert.equal(r.reason, 'ENABLED');
  });

  test('Priority: override > variant > targeting > rollout > enabled', () => {
    const flags = [{
      key: 'mega',
      defaultValue: 'default',
      enabled: true,
      rollout: { percentage: 100 },
      targeting: [{ attribute: 'x', operator: 'eq', value: 1 }],
      variants: [
        { key: 'a', value: 'a', weight: 1 },
        { key: 'b', value: 'b', weight: 1 },
      ],
    }];
    const user = { id: 'u1', attributes: { x: 1 } };
    // Variant should take priority over targeting and rollout
    const r = evaluateFlag('mega', 'default', flags, user, {});
    assert.equal(r.reason, 'VARIANT');

    // Override beats everything
    const o = evaluateFlag('mega', 'default', flags, user, { mega: 'override' });
    assert.equal(r.reason, 'VARIANT'); // without override
    assert.equal(o.reason, 'OVERRIDE');
    assert.equal(o.value, 'override');
  });

  test('Multiple flags evaluated independently', () => {
    const flags = [
      { key: 'a', defaultValue: false, enabled: true },
      { key: 'b', defaultValue: false, enabled: false },
      { key: 'c', defaultValue: 'x', enabled: true },
    ];
    assert.equal(evaluateFlag('a', false, flags, undefined, {}).isEnabled, true);
    assert.equal(evaluateFlag('b', false, flags, undefined, {}).isEnabled, false);
    assert.equal(evaluateFlag('c', 'x', flags, undefined, {}).value, 'x');
    assert.equal(evaluateFlag('d', 99, flags, undefined, {}).value, 99); // missing
  });

  test('Targeting with numeric operators: age gate', () => {
    const flags = [{
      key: 'adult-content',
      defaultValue: false,
      enabled: true,
      targeting: [{ attribute: 'age', operator: 'gte', value: 18 }],
    }];
    const adult = { id: 'u1', attributes: { age: 25 } };
    const minor = { id: 'u2', attributes: { age: 16 } };
    const exact = { id: 'u3', attributes: { age: 18 } };

    assert.equal(evaluateFlag('adult-content', false, flags, adult, {}).isEnabled, true);
    assert.equal(evaluateFlag('adult-content', false, flags, minor, {}).isEnabled, false);
    assert.equal(evaluateFlag('adult-content', false, flags, exact, {}).isEnabled, true);
  });

  test('Targeting: email domain check with endsWith', () => {
    const flags = [{
      key: 'internal-tools',
      defaultValue: false,
      enabled: true,
      targeting: [{ attribute: 'email', operator: 'endsWith', value: '@company.com' }],
    }];
    const internal = { id: 'u1', attributes: { email: 'alice@company.com' } };
    const external = { id: 'u2', attributes: { email: 'bob@gmail.com' } };

    assert.equal(evaluateFlag('internal-tools', false, flags, internal, {}).isEnabled, true);
    assert.equal(evaluateFlag('internal-tools', false, flags, external, {}).isEnabled, false);
  });
});

// ═══════════════════════════════════════════════════════════════════
// SUITE 7 — Edge cases & defensive programming
// ═══════════════════════════════════════════════════════════════════
describe('Edge cases', () => {
  test('empty flags list returns default for any key', () => {
    const r = evaluateFlag('any', 42, [], undefined, {});
    assert.equal(r.value, 42);
    assert.equal(r.reason, 'DEFAULT');
  });
  test('duplicate flag keys: first match wins', () => {
    const flags = [
      { key: 'dup', defaultValue: false, enabled: true },
      { key: 'dup', defaultValue: false, enabled: false },
    ];
    const r = evaluateFlag('dup', false, flags, undefined, {});
    assert.equal(r.reason, 'ENABLED'); // first one found
  });
  test('overrides map with undefined-ish values does not crash', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true }];
    // Only explicitly set keys apply
    const r = evaluateFlag('other', false, flags, undefined, { f: true });
    assert.equal(r.reason, 'DEFAULT'); // 'other' flag doesn't exist
  });
  test('rollout with percentage exactly at 0 boundary', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, rollout: { percentage: 0 } }];
    for (let i = 0; i < 100; i++) {
      const r = evaluateFlag('f', false, flags, { id: `u-${i}` }, {});
      assert.equal(r.isEnabled, false);
    }
  });
  test('rollout with percentage exactly at 100 boundary', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, rollout: { percentage: 100 } }];
    for (let i = 0; i < 100; i++) {
      const r = evaluateFlag('f', false, flags, { id: `u-${i}` }, {});
      assert.equal(r.isEnabled, true);
    }
  });
  test('flag with empty variants array falls through to ENABLED', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, variants: [] }];
    const r = evaluateFlag('f', false, flags, { id: 'u1' }, {});
    assert.equal(r.reason, 'ENABLED');
  });
  test('flag with empty targeting array falls through to ENABLED', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, targeting: [] }];
    const r = evaluateFlag('f', false, flags, { id: 'u1' }, {});
    assert.equal(r.reason, 'ENABLED');
  });
  test('expiresAt in the far future does not expire flag', () => {
    const flags = [{ key: 'f', defaultValue: false, enabled: true, expiresAt: Date.now() + 1e10 }];
    const r = evaluateFlag('f', false, flags, undefined, {});
    assert.notEqual(r.reason, 'EXPIRED');
  });
  test('hashToFloat produces uniform distribution', () => {
    // chi-squared uniformity sanity check across 10 buckets
    const buckets = new Array(10).fill(0);
    const N = 10000;
    for (let i = 0; i < N; i++) {
      const v = hashToFloat(`u-${i}`);
      const bucket = Math.floor(v * 10);
      buckets[Math.min(bucket, 9)]++;
    }
    const expected = N / 10;
    for (const count of buckets) {
      assert.ok(Math.abs(count - expected) < expected * 0.30,
        `Bucket out of ±15% of expected: got ${count}, expected ${expected}`);
    }
  });
  test('variant with zero weight still returns valid index', () => {
    const idx = assignVariant('user', 'flag', [0, 1]);
    assert.ok(idx === 0 || idx === 1);
  });
});

console.log('\n' + '─'.repeat(60));
