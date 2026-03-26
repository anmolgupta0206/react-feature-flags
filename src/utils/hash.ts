/**
 * Deterministic hash: maps a string to a stable float in [0, 1).
 * Uses FNV-1a 32-bit, which is fast, collision-resistant, and dependency-free.
 * Same input always produces same output across environments.
 */
export function hashToFloat(input: string): number {
  let hash = 2166136261; // FNV offset basis (32-bit)
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // Multiply by FNV prime (32-bit), keep within 32-bit unsigned
    hash = (hash * 16777619) >>> 0;
  }
  // Divide by max uint32 to get [0, 1)
  return hash / 0x100000000;
}

/**
 * Deterministic rollout check.
 * Returns true if the user should be included in the rollout percentage.
 *
 * @param userId    Unique user identifier
 * @param flagKey   Flag key (or custom seed)
 * @param percentage 0–100
 */
export function isInRollout(userId: string, flagKey: string, percentage: number): boolean {
  if (percentage <= 0) return false;
  if (percentage >= 100) return true;
  const bucket = hashToFloat(`${flagKey}:${userId}`) * 100;
  return bucket < percentage;
}

/**
 * Deterministic variant assignment for A/B tests.
 * Returns the index of the selected variant, using weighted distribution.
 *
 * @param userId   Unique user identifier
 * @param flagKey  Flag key (used as seed)
 * @param weights  Array of variant weights (e.g. [1, 1, 2])
 */
export function assignVariant(userId: string, flagKey: string, weights: number[]): number {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return 0;

  const bucket = hashToFloat(`variant:${flagKey}:${userId}`) * total;
  let cumulative = 0;
  for (let i = 0; i < weights.length; i++) {
    cumulative += weights[i]!;
    if (bucket < cumulative) return i;
  }
  return weights.length - 1;
}
