# Changelog

All notable changes to this project will be documented in this file.

## [1.0.0] - 2025-03-25

### Added
- `FeatureFlagProvider` with static flags, remote fetch, polling, storage cache
- `useFlag` hook — typed flag evaluation
- `useFlagResult` hook — full EvaluationResult with reason and variantKey
- `useFlags` hook — evaluate multiple flags at once
- `useFlagVariant` hook — active A/B variant key
- `useFeatureFlagOverride` hook — programmatic local overrides
- `useFlagStatus` hook — loading/error/lastUpdated
- `useSetUser` hook — runtime user context update
- `useRefreshFlags` hook — manual remote refresh trigger
- `<FeatureFlag>` component with `fallback` and `whenValue` props
- `withFeatureFlag` HOC
- 8-level evaluation priority chain
- 11 targeting operators
- Deterministic FNV-1a rollout hashing
- Weighted A/B variant assignment
- `expiresAt` auto-expiry
- Pluggable `StorageAdapter` interface (localStorage, AsyncStorage, MMKV)
- Zero runtime dependencies
- Full TypeScript generics
- 105 passing tests via `node:test`
