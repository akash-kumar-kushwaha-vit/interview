const ROUND_TYPES = new Set(["hr", "technical", "coding"]);
const MAX_PROMPT_LENGTH = 12000;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function legacyAssessmentConfiguration(assessment = {}) {
  const duration = Math.max(1, Number(assessment.duration_minutes) || 60);
  return {
    job_role: "",
    job_description: "",
    experience_level: "Custom",
    required_skills: [],
    preferred_skills: [],
    start_at: "",
    expires_at: "",
    rounds: [
      { type: "coding", enabled: true, order: 0, duration_minutes: duration, weight: 100 },
      { type: "hr", enabled: false, order: 1, duration_minutes: 15, weight: 0 },
      { type: "technical", enabled: false, order: 2, duration_minutes: 25, weight: 0 },
    ],
    ai: {
      interviewer_name: "AI Interviewer",
      interviewer_role: "Professional interviewer",
      language: "English",
      communication_style: "Professional",
      difficulty: "Adaptive",
      question_count: 5,
      max_followups: 2,
      max_response_seconds: 180,
      adaptive_questioning: true,
      resume_personalization: true,
      hr: { prompt: "", questions: [], question_mode: "ai" },
      technical: { prompt: "", questions: [], question_mode: "ai", technologies: [] },
    },
    policy: {
      resume_required: false,
      camera_required: false,
      microphone_required: false,
      fullscreen_preferred: false,
      tab_monitoring: true,
      face_missing_detection: true,
      multiple_face_detection: true,
      clipboard_restrictions: true,
      screenshot_monitoring: true,
      warning_threshold: 5,
    },
  };
}

export function normalizeIsoUtc(value) {
  if (!value) return "";
  const raw = String(value).trim();
  if (!raw) return "";
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return raw;
  return new Date(parsed).toISOString();
}

export function evaluateAssessmentSchedule(configuration = {}, nowSeconds = Math.floor(Date.now() / 1000)) {
  const startMs = configuration?.start_at ? Date.parse(String(configuration.start_at)) : NaN;
  const expiresMs = configuration?.expires_at ? Date.parse(String(configuration.expires_at)) : NaN;
  const hasStart = Number.isFinite(startMs);
  const hasExpiry = Number.isFinite(expiresMs);
  const startSec = hasStart ? Math.floor(startMs / 1000) : null;
  const expiresSec = hasExpiry ? Math.floor(expiresMs / 1000) : null;

  let scheduleStatus = "always_open";
  if (hasStart && nowSeconds < startSec) {
    scheduleStatus = "upcoming";
  } else if (hasExpiry && nowSeconds >= expiresSec) {
    scheduleStatus = "expired";
  } else if (hasStart || hasExpiry) {
    scheduleStatus = "open";
  }

  return {
    schedule_start_at: hasStart ? new Date(startMs).toISOString() : null,
    schedule_expires_at: hasExpiry ? new Date(expiresMs).toISOString() : null,
    start_sec: startSec,
    expires_sec: expiresSec,
    schedule_status: scheduleStatus,
    can_start: scheduleStatus === "open" || scheduleStatus === "always_open",
    starts_in_seconds: startSec !== null ? Math.max(0, startSec - nowSeconds) : 0,
    window_remaining_seconds: expiresSec !== null ? Math.max(0, expiresSec - nowSeconds) : null,
    server_now: nowSeconds,
  };
}

export function normalizeAssessmentConfiguration(value, assessment = {}) {
  const defaults = legacyAssessmentConfiguration(assessment);
  if (!isRecord(value)) return defaults;
  const rounds = Array.isArray(value.rounds) ? value.rounds : defaults.rounds;
  const ai = isRecord(value.ai) ? value.ai : {};
  const policy = isRecord(value.policy) ? value.policy : {};
  const hasAiRound = rounds.some((round) => round?.enabled && ["hr", "technical"].includes(round.type));
  const defaultAi = defaults.ai;
  const parsedThreshold = Number(policy.warning_threshold);
  const warningThreshold = Number.isInteger(parsedThreshold) && parsedThreshold >= 1 && parsedThreshold <= 20
    ? parsedThreshold
    : defaults.policy.warning_threshold;

  return {
    ...defaults,
    ...value,
    start_at: value.start_at ? normalizeIsoUtc(value.start_at) : "",
    expires_at: value.expires_at ? normalizeIsoUtc(value.expires_at) : "",
    rounds: rounds.map((round, index) => {
      const type = ROUND_TYPES.has(round?.type) ? round.type : defaults.rounds[index]?.type || "coding";
      const defaultRound = defaults.rounds.find((item) => item.type === type) || defaults.rounds[0];
      return {
        ...defaultRound,
        ...(isRecord(round) ? round : {}),
        type,
        enabled: Boolean(round?.enabled),
        order: Number.isFinite(Number(round?.order)) ? Number(round.order) : index,
        duration_minutes: Number(round?.duration_minutes) || defaultRound.duration_minutes,
        weight: Number(round?.weight) || 0,
      };
    }),
    ai: {
      ...defaultAi,
      ...ai,
      hr: { ...defaultAi.hr, ...(isRecord(ai.hr) ? ai.hr : {}) },
      technical: { ...defaultAi.technical, ...(isRecord(ai.technical) ? ai.technical : {}) },
    },
    policy: {
      ...defaults.policy,
      ...policy,
      warning_threshold: warningThreshold,
      resume_required: policy.resume_required === undefined ? hasAiRound : Boolean(policy.resume_required),
    },
  };
}

export function validateAssessmentConfiguration(configuration, { hasAiProvider = true } = {}) {
  const errors = [];
  const enabledRounds = configuration.rounds
    .filter((round) => round.enabled)
    .sort((a, b) => a.order - b.order);

  if (!enabledRounds.length) errors.push("Enable at least one assessment round.");
  for (const round of enabledRounds) {
    if (!Number.isInteger(round.duration_minutes) || round.duration_minutes < 1 || round.duration_minutes > 600) {
      errors.push(`${round.type} round duration must be from 1 to 600 minutes.`);
    }
    if (!Number.isFinite(round.weight) || round.weight < 0 || round.weight > 100) {
      errors.push(`${round.type} round weight must be from 0 to 100 percent.`);
    }
  }
  const weightTotal = enabledRounds.reduce((total, round) => total + round.weight, 0);
  if (enabledRounds.length && Math.abs(weightTotal - 100) > 0.001) {
    errors.push("Enabled round evaluation weights must total 100%.");
  }

  const aiRounds = enabledRounds.filter((round) => round.type === "hr" || round.type === "technical");
  if (aiRounds.length && !hasAiProvider) errors.push("Configure the AI provider before publishing HR or technical rounds.");
  if (aiRounds.length) {
    const ai = configuration.ai;
    if (!Number.isInteger(Number(ai.question_count)) || ai.question_count < 1 || ai.question_count > 30) {
      errors.push("AI question count must be from 1 to 30.");
    }
    if (!Number.isInteger(Number(ai.max_followups)) || ai.max_followups < 0 || ai.max_followups > 10) {
      errors.push("Maximum follow-up questions must be from 0 to 10.");
    }
    for (const type of ["hr", "technical"]) {
      const round = enabledRounds.find((item) => item.type === type);
      if (!round) continue;
      const config = ai[type];
      if (String(config.prompt || "").length > MAX_PROMPT_LENGTH) {
        errors.push(`${type.toUpperCase()} interviewer prompt cannot exceed ${MAX_PROMPT_LENGTH} characters.`);
      }
      if (!["ai", "company", "mixed"].includes(config.question_mode)) {
        errors.push(`${type.toUpperCase()} question mode is invalid.`);
      }
      if (config.question_mode !== "ai" && (!Array.isArray(config.questions) || !config.questions.some((question) => String(question).trim()))) {
        errors.push(`${type.toUpperCase()} round needs at least one company-defined question.`);
      }
    }
  }

  if (configuration.start_at && !Number.isFinite(Date.parse(configuration.start_at))) errors.push("Assessment start date is invalid.");
  if (configuration.expires_at && !Number.isFinite(Date.parse(configuration.expires_at))) errors.push("Assessment expiry date is invalid.");
  if (configuration.start_at && configuration.expires_at && Date.parse(configuration.expires_at) <= Date.parse(configuration.start_at)) {
    errors.push("Assessment expiry must be after its start date.");
  }
  if (!String(configuration.instructions || "").trim()) errors.push("Candidate instructions are required.");
  return errors;
}

export function assessmentTotalDuration(configuration) {
  return configuration.rounds
    .filter((round) => round.enabled)
    .reduce((total, round) => total + (Number(round.duration_minutes) || 0), 0);
}
