/**
 * Adversarial payload validation spec for Lunar Liquidity Firestore rules.
 * Mirrors the 12 Dirty Dozen checks documented in security_spec.md.
 */

export const DIRTY_DOZEN_CASES = [
  { name: 'cross_user_list', path: '/users/userB/researchRuns', expected: 'PERMISSION_DENIED' },
  { name: 'unverified_email_create', emailVerified: false, expected: 'PERMISSION_DENIED' },
  { name: 'identity_spoof_userId', payload: { userId: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: 'shadow_field_injection', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'oversized_doc_id', idLength: 500, expected: 'PERMISSION_DENIED' },
  { name: 'oversized_note_payload', noteLength: 50000, expected: 'PERMISSION_DENIED' },
  { name: 'unbounded_phases_array', phasesCount: 50, expected: 'PERMISSION_DENIED' },
  { name: 'type_poison_note_boolean', payload: { note: true }, expected: 'PERMISSION_DENIED' },
  { name: 'immutable_createdAt_tamper', payload: { createdAt: '1999-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'forged_client_timestamp', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'invalid_timezone_enum', payload: { timezone: 'Mars/Olympus' }, expected: 'PERMISSION_DENIED' },
  { name: 'root_collection_access', path: '/researchRuns/123', expected: 'PERMISSION_DENIED' },
  { name: 'invalid_alert_lead_time_enum', path: '/users/userA/alertConfigs/default', payload: { leadTimeHours: 999 }, expected: 'PERMISSION_DENIED' },
  { name: 'unbounded_dismissed_event_ids', path: '/users/userA/alertConfigs/default', dismissedCount: 200, expected: 'PERMISSION_DENIED' },
] as const;
