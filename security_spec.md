# Firestore Security Specification — Lunar Liquidity

## 1. Data Invariants
1. All persisted researcher artifacts (`preferences`, `alertConfigs`, `researchRuns`, `observations`, `dataSourceLogs`) live strictly beneath `/users/{userId}/...` where `userId` equals `request.auth.uid`.
2. Unauthenticated callers have zero read or write access to Firestore collections.
3. Every write requires `request.auth.token.email_verified == true`.
4. All document IDs (`userId`, `prefId`, `configId`, `runId`, `obsId`, `logId`) must match `^[a-zA-Z0-9_-]+$` and stay `<= 128` characters.
5. Every string field enforces strict `.size()` bounds; bounded arrays (`phases` `<= 4`, `dismissedEventIds` `<= 50`) enforce element type and size constraints.
6. Server timestamps (`request.time`) are enforced on `createdAt` and `updatedAt`; `userId` and `createdAt` are immutable on update.
7. Updates use action-specific `affectedKeys().hasOnly(...)` allowlists combined with `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-user read/list**: User A lists `/users/userB/researchRuns` or reads `/users/userB/alertConfigs/default` -> DENIED (`isOwner(userId)` + `resource.data.userId == request.auth.uid`).
2. **Unverified email write**: User with `email_verified == false` creates a `researchRun` or `alertConfigs/default` -> DENIED.
3. **Identity spoofing**: User A creates `/users/userA/observations/obs1` with `userId: "userB"` -> DENIED (`incoming().userId == request.auth.uid`).
4. **Shadow field injection**: Create `researchRun` or `alertConfigs/default` with extra `isAdmin: true` key -> DENIED (`keys().hasOnly(...)`).
5. **Oversized ID poisoning**: Write to `/users/{uid}/researchRuns/${'a'.repeat(500)}` -> DENIED (`isValidId()`).
6. **Oversized note payload (Denial of Wallet)**: Create `observation` with `note` of 50,000 chars -> DENIED (`note.size() <= 2000`).
7. **Unbounded array injection**: Create `researchRun` with `phases` containing 50 strings or `alertConfigs/default` with 200 `dismissedEventIds` -> DENIED (`phases.size() <= 4`, `dismissedEventIds.size() <= 50`).
8. **Type poisoning on update**: Update `observation` setting `note` to a boolean `true` or `alertConfigs/default` setting `leadTimeHours` to `"24"` -> DENIED (`isValidObservation` / `isValidAlertConfig`).
9. **Immutable timestamp tampering**: Update `observation` modifying `createdAt` -> DENIED (`incoming().createdAt == existing().createdAt`).
10. **Client-forged timestamp**: Create `researchRun` or `alertConfigs/default` with timestamp set to a past client date instead of `request.time` -> DENIED (`== request.time`).
11. **Invalid enum injection**: Create `preferences` with `timezone: "Mars/Olympus"` or `alertConfigs/default` with `leadTimeHours: 999` -> DENIED (`in [...]`).
12. **Blanket root collection access**: Attempt read/write on `/researchRuns/123` or `/test/connection` -> DENIED (default deny catch-all).
