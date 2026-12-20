// Eval-side reader for autonomy policy profiles (B1 candidate support).
// The shipped mission-driver law layer is a Non-Goal for this plan, so the
// starter-profile resolution lives here as the minimal gate-reading layer the
// eval tooling consumes; promotion into the shipped policy + law layer is a
// Phase 4 adjudication decision.

export const PROFILE_FIELDS = ['defaultMode', 'keepEnforce', 'summaryReport'];
export const PROFILE_MODES = ['enforce', 'warn', 'observe'];

export function resolvePolicyProfile(policy, profileName) {
  const profiles = policy?.profiles;
  if (!profiles || !profiles[profileName]) {
    throw new Error(`policy has no profile: ${profileName}`);
  }
  const profile = profiles[profileName];
  for (const field of Object.keys(profile)) {
    if (!PROFILE_FIELDS.includes(field)) throw new Error(`unknown profile field: ${field}`);
  }
  if (!PROFILE_MODES.includes(profile.defaultMode)) {
    throw new Error(`profile defaultMode invalid: ${profile.defaultMode}`);
  }
  const keep = new Set(profile.keepEnforce || []);
  const gates = (policy.gates || []).map((gate) => ({
    ...gate,
    baselineMode: gate.mode,
    mode: keep.has(gate.id) ? 'enforce' : profile.defaultMode,
    downgraded: !keep.has(gate.id) && gate.mode === 'enforce' && profile.defaultMode !== 'enforce',
  }));
  return {
    profile: profileName,
    gates,
    summaryReport: profile.summaryReport === true,
    warnCount: gates.filter((g) => g.mode === 'warn').length,
    enforceCount: gates.filter((g) => g.mode === 'enforce').length,
  };
}

export function summaryReportLines(resolved) {
  const lines = [
    `policy profile: ${resolved.profile} (enforce=${resolved.enforceCount}, warn=${resolved.warnCount})`,
  ];
  for (const gate of resolved.gates.filter((g) => g.downgraded)) {
    lines.push(`warn: ${gate.id} (${gate.baselineMode} → warn)`);
  }
  return lines;
}
