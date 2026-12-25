export const proctoringConfig = {
  faceMissingThresholdMs: 60_000,
  faceMissingGraceMs: 1_500,
  faceRecoveryThresholdMs: 2_000,
  multipleFaceThresholdMs: 3_000,
  tabSwitchThresholdMs: 10_000,
  maxWarnings: 8,
  detectionIntervalMs: 300,
  minimumFaceConfidence: 0.6,
};

export function createEpisodeId(prefix) {
  const randomPart = globalThis.crypto?.randomUUID?.()
    || `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`;
}
