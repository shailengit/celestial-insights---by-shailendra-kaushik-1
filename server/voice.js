// Live astrologer voice: short-lived LiveKit tokens and the server-side report
// context the Python worker fetches when an agent joins a room.
//
// Two invariants shape this module:
//
//   1. Chart data never travels in the browser token. The token carries only a
//      random identity and a room name; the report lives in this process's
//      bounded, expiring store and is readable only with the worker's internal
//      key.
//   2. The client cannot choose instructions. The request body is exactly
//      { reportType, report }; any other field - `systemPrompt`, `instructions`,
//      `metadata` - is rejected, and the report is rebuilt from known fields
//      before it is stored.
//
// The store is deliberately in-memory: a room context is only useful for the
// life of one 15-minute call. A restart loses calls in flight, which is fine;
// it also means no chart data is ever written to disk.

import crypto from 'node:crypto';
import express from 'express';
import {
  AccessToken,
  RoomAgentDispatch,
  RoomConfiguration,
  TrackSource,
} from 'livekit-server-sdk';

export const AGENT_NAME = 'celestial-astrologer';
export const REPORT_TYPES = ['horoscope', 'compatibility'];

// The whole request body, before validation. Reports are prose and chart rows;
// 256 KiB is comfortably above a real report and far below the app's global
// 20 MiB JSON limit, so a malformed or hostile upload never reaches the
// validator or the context store.
export const MAX_REPORT_BYTES = 256 * 1024;

// Token lifetime. The context outlives it by a little so a slow worker start
// can still fetch the report after the browser received its token.
export const TOKEN_TTL = '15m';
export const TOKEN_TTL_SECONDS = 15 * 60;
export const CONTEXT_TTL_MS = 20 * 60 * 1000;
export const MAX_CONTEXT_ENTRIES = 500;

// Basic per-IP throttle for token minting. The endpoint is cheap, but it is the
// only unauthenticated route that allocates a room and a token.
export const TOKEN_RATE_WINDOW_MS = 60 * 1000;
export const TOKEN_RATE_MAX = 10;
export const TOKEN_RATE_MAX_KEYS = 1000;

// Report fields are bounded so a single valid-looking report cannot exhaust the
// context store or make the worker build a pathologically large prompt.
const MAX_STRING = 20_000;
const MAX_SHORT_STRING = 500;
const MAX_ARRAY = 128;
const MAX_VARGA_KEYS = 32;

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isString = (value, max = MAX_STRING) =>
  typeof value === 'string' && value.length <= max;
const isNonEmptyString = (value, max = MAX_STRING) =>
  isString(value, max) && value.trim().length > 0;
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isScore = (value) => isNumber(value) && value >= 0 && value <= 100;

function pushError(errors, path, expectation) {
  errors.push(`${path} ${expectation}`);
}

function requireString(obj, key, path, errors, { max = MAX_STRING, nonEmpty = false } = {}) {
  const value = obj[key];
  const valid = nonEmpty ? isNonEmptyString(value, max) : isString(value, max);
  if (!valid) {
    pushError(
      errors,
      `${path}.${key}`,
      `must be ${nonEmpty ? 'a non-empty' : 'a'} string of at most ${max} characters`
    );
    return undefined;
  }
  return value;
}

function optionalString(obj, key, path, errors, { max = MAX_STRING } = {}) {
  if (obj[key] === undefined) return undefined;
  return requireString(obj, key, path, errors, { max });
}

function requireNumber(obj, key, path, errors, { min, max } = {}) {
  const value = obj[key];
  if (
    !isNumber(value) ||
    (min !== undefined && value < min) ||
    (max !== undefined && value > max)
  ) {
    const bounds =
      min !== undefined && max !== undefined
        ? ` between ${min} and ${max}`
        : min !== undefined
          ? ` at least ${min}`
          : max !== undefined
            ? ` at most ${max}`
            : '';
    pushError(errors, `${path}.${key}`, `must be a finite number${bounds}`);
    return undefined;
  }
  return value;
}

function requireStringArray(obj, key, path, errors, { maxItems = MAX_ARRAY, maxLength = MAX_STRING } = {}) {
  const value = obj[key];
  if (!Array.isArray(value) || value.length > maxItems) {
    pushError(errors, `${path}.${key}`, `must be an array of at most ${maxItems} strings`);
    return undefined;
  }
  const out = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!isString(value[i], maxLength)) {
      pushError(errors, `${path}.${key}[${i}]`, `must be a string of at most ${maxLength} characters`);
      return undefined;
    }
    out.push(value[i]);
  }
  return out;
}

function requireObject(value, path, errors) {
  if (!isPlainObject(value)) {
    pushError(errors, path, 'must be an object');
    return undefined;
  }
  return value;
}

// --- horoscope -------------------------------------------------------------

function validatePlanet(value, path, errors) {
  if (!isPlainObject(value)) {
    pushError(errors, path, 'must be an object');
    return undefined;
  }
  return {
    planet: requireString(value, 'planet', path, errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
    sign: requireString(value, 'sign', path, errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
    degrees: requireString(value, 'degrees', path, errors, { max: MAX_SHORT_STRING }),
    nakshatra: optionalString(value, 'nakshatra', path, errors, { max: MAX_SHORT_STRING }),
    pada: value.pada === undefined ? undefined : requireNumber(value, 'pada', path, errors),
    lordSubLord: optionalString(value, 'lordSubLord', path, errors, { max: MAX_SHORT_STRING }),
  };
}

function validateSignPair(value, path, errors) {
  if (!isPlainObject(value)) {
    pushError(errors, path, 'must be an object');
    return undefined;
  }
  return {
    planet: requireString(value, 'planet', path, errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
    sign: requireString(value, 'sign', path, errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
  };
}

function validateHoroscope(report) {
  const errors = [];
  const out = {};

  out.name = requireString(report, 'name', 'report', errors, { nonEmpty: true, max: 200 });
  out.location = requireString(report, 'location', 'report', errors, { max: MAX_SHORT_STRING });
  out.latitude = requireNumber(report, 'latitude', 'report', errors, { min: -90, max: 90 });
  out.longitude = requireNumber(report, 'longitude', 'report', errors, { min: -180, max: 180 });

  if (!['Western', 'Vedic'].includes(report.astrologySystem)) {
    pushError(errors, 'report.astrologySystem', "must be 'Western' or 'Vedic'");
  } else {
    out.astrologySystem = report.astrologySystem;
  }

  out.sunSign = requireString(report, 'sunSign', 'report', errors, { nonEmpty: true, max: MAX_SHORT_STRING });
  out.ascendantSign = requireString(report, 'ascendantSign', 'report', errors, { nonEmpty: true, max: MAX_SHORT_STRING });
  out.moonSign = requireString(report, 'moonSign', 'report', errors, { nonEmpty: true, max: MAX_SHORT_STRING });

  if (report.moonNakshatra !== undefined) {
    const nakshatra = requireObject(report.moonNakshatra, 'report.moonNakshatra', errors);
    if (nakshatra) {
      out.moonNakshatra = {
        name: requireString(nakshatra, 'name', 'report.moonNakshatra', errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
        pada: requireNumber(nakshatra, 'pada', 'report.moonNakshatra', errors),
      };
    }
  }

  if (!Array.isArray(report.planetaryPositions) || report.planetaryPositions.length === 0 || report.planetaryPositions.length > 64) {
    pushError(errors, 'report.planetaryPositions', 'must be an array of 1 to 64 positions');
  } else {
    out.planetaryPositions = report.planetaryPositions.map((position, i) =>
      validatePlanet(position, `report.planetaryPositions[${i}]`, errors)
    );
  }

  const character = requireObject(report.characterAnalysis, 'report.characterAnalysis', errors);
  if (character) {
    out.characterAnalysis = {
      coreTraits: requireString(character, 'coreTraits', 'report.characterAnalysis', errors, { nonEmpty: true }),
      strengths: requireString(character, 'strengths', 'report.characterAnalysis', errors, { nonEmpty: true }),
      challenges: requireString(character, 'challenges', 'report.characterAnalysis', errors, { nonEmpty: true }),
    };
  }

  out.generalOutlook = requireString(report, 'generalOutlook', 'report', errors, { nonEmpty: true });

  if (!Array.isArray(report.yearlyForecasts) || report.yearlyForecasts.length > 20) {
    pushError(errors, 'report.yearlyForecasts', 'must be an array of at most 20 forecasts');
  } else {
    out.yearlyForecasts = report.yearlyForecasts.map((forecast, i) => {
      const path = `report.yearlyForecasts[${i}]`;
      const item = requireObject(forecast, path, errors);
      if (!item) return undefined;
      return {
        year: requireNumber(item, 'year', path, errors),
        health: requireString(item, 'health', path, errors),
        finance: requireString(item, 'finance', path, errors),
        familyLife: requireString(item, 'familyLife', path, errors),
        careerAndRelationships: requireString(item, 'careerAndRelationships', path, errors),
      };
    });
  }

  out.tenYearOutlook = requireString(report, 'tenYearOutlook', 'report', errors, { nonEmpty: true });

  if (report.d9Chart !== undefined) {
    if (!Array.isArray(report.d9Chart) || report.d9Chart.length > MAX_ARRAY) {
      pushError(errors, 'report.d9Chart', `must be an array of at most ${MAX_ARRAY} positions`);
    } else {
      out.d9Chart = report.d9Chart.map((position, i) =>
        validateSignPair(position, `report.d9Chart[${i}]`, errors)
      );
    }
  }

  if (report.vargas !== undefined) {
    if (!isPlainObject(report.vargas)) {
      pushError(errors, 'report.vargas', 'must be an object');
    } else if (Object.keys(report.vargas).length > MAX_VARGA_KEYS) {
      pushError(errors, 'report.vargas', `must have at most ${MAX_VARGA_KEYS} entries`);
    } else {
      out.vargas = {};
      for (const [key, chart] of Object.entries(report.vargas)) {
        const path = `report.vargas.${key}`;
        if (!Array.isArray(chart) || chart.length > MAX_ARRAY) {
          pushError(errors, path, `must be an array of at most ${MAX_ARRAY} positions`);
          continue;
        }
        out.vargas[key] = chart.map((position, i) => validateSignPair(position, `${path}[${i}]`, errors));
      }
    }
  }

  if (report.transits !== undefined) {
    if (!Array.isArray(report.transits) || report.transits.length > MAX_ARRAY) {
      pushError(errors, 'report.transits', `must be an array of at most ${MAX_ARRAY} transits`);
    } else {
      out.transits = report.transits.map((transit, i) => {
        const path = `report.transits[${i}]`;
        const item = requireObject(transit, path, errors);
        if (!item) return undefined;
        return {
          planet: requireString(item, 'planet', path, errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
          currentSign: requireString(item, 'currentSign', path, errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
          impact: requireString(item, 'impact', path, errors),
        };
      });
    }
  }

  const guidance = requireObject(report.lifeManeuverGuidance, 'report.lifeManeuverGuidance', errors);
  if (guidance) {
    out.lifeManeuverGuidance = {
      focusArea: requireString(guidance, 'focusArea', 'report.lifeManeuverGuidance', errors, { nonEmpty: true }),
      actionableAdvice: requireString(guidance, 'actionableAdvice', 'report.lifeManeuverGuidance', errors, { nonEmpty: true }),
    };
  }

  out.disclaimer = requireString(report, 'disclaimer', 'report', errors, { nonEmpty: true });

  if (errors.length) return { ok: false, error: errors[0] };
  return { ok: true, report: out };
}

// --- compatibility ---------------------------------------------------------

function validatePerson(value, path, errors) {
  if (!isPlainObject(value)) {
    pushError(errors, path, 'must be an object');
    return undefined;
  }
  return {
    name: requireString(value, 'name', path, errors, { nonEmpty: true, max: 200 }),
    sunSign: requireString(value, 'sunSign', path, errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
    moonSign: requireString(value, 'moonSign', path, errors, { nonEmpty: true, max: MAX_SHORT_STRING }),
  };
}

function validateCompatibilityArea(value, path, errors) {
  const area = requireObject(value, path, errors);
  if (!area) return undefined;
  const score = area.score;
  if (!isScore(score)) pushError(errors, `${path}.score`, 'must be a number between 0 and 100');
  return {
    score,
    analysis: requireString(area, 'analysis', path, errors, { nonEmpty: true }),
  };
}

function validateCompatibility(report) {
  const errors = [];
  const out = {};

  out.person1 = validatePerson(report.person1, 'report.person1', errors);
  out.person2 = validatePerson(report.person2, 'report.person2', errors);

  if (!isScore(report.overallScore)) {
    pushError(errors, 'report.overallScore', 'must be a number between 0 and 100');
  } else {
    out.overallScore = report.overallScore;
  }

  const areas = requireObject(report.compatibilityAreas, 'report.compatibilityAreas', errors);
  if (areas) {
    out.compatibilityAreas = {
      emotional: validateCompatibilityArea(areas.emotional, 'report.compatibilityAreas.emotional', errors),
      communication: validateCompatibilityArea(areas.communication, 'report.compatibilityAreas.communication', errors),
      valuesAndGoals: validateCompatibilityArea(areas.valuesAndGoals, 'report.compatibilityAreas.valuesAndGoals', errors),
      dynamicSynergy: validateCompatibilityArea(areas.dynamicSynergy, 'report.compatibilityAreas.dynamicSynergy', errors),
    };
  }

  out.strengths = requireStringArray(report, 'strengths', 'report', errors);
  out.challenges = requireStringArray(report, 'challenges', 'report', errors);
  out.verdict = requireString(report, 'verdict', 'report', errors, { nonEmpty: true });
  out.disclaimer = requireString(report, 'disclaimer', 'report', errors, { nonEmpty: true });

  if (report.vedicSpecifics !== undefined) {
    const specifics = requireObject(report.vedicSpecifics, 'report.vedicSpecifics', errors);
    if (specifics) {
      out.vedicSpecifics = {
        gunMilanScore: requireString(specifics, 'gunMilanScore', 'report.vedicSpecifics', errors, { max: MAX_SHORT_STRING }),
        keyDoshas: requireStringArray(specifics, 'keyDoshas', 'report.vedicSpecifics', errors),
      };
    }
  }

  if (report.westernSpecifics !== undefined) {
    const specifics = requireObject(report.westernSpecifics, 'report.westernSpecifics', errors);
    if (specifics) {
      out.westernSpecifics = {
        keyAspects: requireStringArray(specifics, 'keyAspects', 'report.westernSpecifics', errors),
      };
    }
  }

  if (errors.length) return { ok: false, error: errors[0] };
  return { ok: true, report: out };
}

/**
 * Validate and normalise a token request body.
 *
 * Only `reportType` and `report` are allowed at the top level. Unknown fields
 * are rejected rather than ignored, so a caller cannot smuggle a system prompt
 * or arbitrary model instructions in alongside a valid report.
 */
export function validateReportPayload(body) {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const unexpected = Object.keys(body).filter((key) => key !== 'reportType' && key !== 'report');
  if (unexpected.length) {
    return { ok: false, error: `Unexpected field(s): ${unexpected.join(', ')}` };
  }

  if (!REPORT_TYPES.includes(body.reportType)) {
    return { ok: false, error: `reportType must be one of: ${REPORT_TYPES.join(', ')}` };
  }
  if (!isPlainObject(body.report)) {
    return { ok: false, error: 'report must be an object' };
  }

  let serialised;
  try {
    serialised = JSON.stringify(body);
  } catch {
    return { ok: false, error: 'Request body is not serialisable JSON' };
  }
  if (Buffer.byteLength(serialised, 'utf8') > MAX_REPORT_BYTES) {
    return { ok: false, error: `Report payload must be at most ${MAX_REPORT_BYTES} bytes` };
  }

  const result =
    body.reportType === 'horoscope'
      ? validateHoroscope(body.report)
      : validateCompatibility(body.report);

  if (!result.ok) return result;
  return { ok: true, reportType: body.reportType, report: result.report };
}

// --- bounded stores ---------------------------------------------------------

/**
 * Bounded, expiring in-memory Map keyed by room name.
 *
 * Expiry is swept lazily on every accessor; capacity evicts the oldest room.
 * Both are deliberate: a room context is worthless after its call, and a
 * bounded store means a token-minting flood cannot grow process memory without
 * limit.
 */
export class VoiceContextStore {
  constructor({ ttlMs = CONTEXT_TTL_MS, maxEntries = MAX_CONTEXT_ENTRIES, now = Date.now } = {}) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.now = now;
    this.entries = new Map();
  }

  set(roomName, value) {
    this.sweep();
    if (!this.entries.has(roomName) && this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      this.entries.delete(oldest);
    }
    const entry = { ...value, expiresAt: this.now() + this.ttlMs };
    this.entries.set(roomName, entry);
    return entry;
  }

  get(roomName) {
    this.sweep();
    const entry = this.entries.get(roomName);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(roomName);
      return undefined;
    }
    return entry;
  }

  delete(roomName) {
    return this.entries.delete(roomName);
  }

  clear() {
    this.entries.clear();
  }

  sweep() {
    const now = this.now();
    for (const [roomName, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(roomName);
    }
  }

  get size() {
    this.sweep();
    return this.entries.size;
  }
}

/** A small fixed-window per-key limiter; no framework, no timers. */
export class RateLimiter {
  constructor({
    windowMs = TOKEN_RATE_WINDOW_MS,
    max = TOKEN_RATE_MAX,
    maxKeys = TOKEN_RATE_MAX_KEYS,
    now = Date.now,
  } = {}) {
    this.windowMs = windowMs;
    this.max = max;
    this.maxKeys = maxKeys;
    this.now = now;
    this.entries = new Map();
  }

  take(key) {
    const now = this.now();
    this.sweep(now);

    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) {
      if (!entry && this.entries.size >= this.maxKeys) {
        const oldest = this.entries.keys().next().value;
        this.entries.delete(oldest);
      }
      entry = { count: 0, resetAt: now + this.windowMs };
      this.entries.set(key, entry);
    }

    if (entry.count >= this.max) {
      return { allowed: false, retryAfterMs: Math.max(0, entry.resetAt - now) };
    }
    entry.count += 1;
    return { allowed: true, remaining: this.max - entry.count };
  }

  sweep(now = this.now()) {
    for (const [key, entry] of this.entries) {
      if (entry.resetAt <= now) this.entries.delete(key);
    }
  }
}

// --- auth/config helpers ----------------------------------------------------

/** Constant-time comparison using fixed-length digests. */
export function secureEquals(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || expected.length === 0) {
    return false;
  }
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function readConfig(env) {
  const config = {
    livekitUrl: (env.LIVEKIT_URL || '').trim(),
    apiKey: (env.LIVEKIT_API_KEY || '').trim(),
    apiSecret: (env.LIVEKIT_API_SECRET || '').trim(),
    internalKey: (env.VOICE_INTERNAL_API_KEY || '').trim(),
  };
  const missing = [];
  if (!config.livekitUrl) missing.push('LIVEKIT_URL');
  if (!config.apiKey) missing.push('LIVEKIT_API_KEY');
  if (!config.apiSecret) missing.push('LIVEKIT_API_SECRET');
  if (!config.internalKey) missing.push('VOICE_INTERNAL_API_KEY');
  return { config, missing };
}

const randomId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

const isEntitled = (subscription) =>
  Boolean(
    subscription &&
      subscription.status === 'active' &&
      ['pro', 'premium'].includes(subscription.plan)
  );

/**
 * Build the Express router mounted at `/api`.
 *
 * Dependencies are injectable so tests can use a real HTTP app with a fake
 * subscription lookup, a controllable clock, and isolated config.
 */
export function createVoiceRouter({
  getSubscription = () => ({ plan: 'free', status: 'inactive' }),
  env = process.env,
  now = Date.now,
  isProduction = env.NODE_ENV === 'production',
  contextStore = new VoiceContextStore({ now }),
  rateLimiter = new RateLimiter({ now }),
  logger = console,
} = {}) {
  const router = express.Router();

  // Route-local parser: the global JSON limit is 20 MiB for chart saves, but a
  // voice report has its own much smaller ceiling and must exceed it with 413
  // before the body is buffered into memory.
  const parseSmallJson = express.json({ limit: MAX_REPORT_BYTES });

  router.post('/livekit/token', parseSmallJson, async (req, res) => {
    res.set('Cache-Control', 'no-store');

    const throttle = rateLimiter.take(req.ip || req.socket?.remoteAddress || 'unknown');
    if (!throttle.allowed) {
      res.set('Retry-After', String(Math.max(1, Math.ceil(throttle.retryAfterMs / 1000))));
      return res.status(429).json({ error: 'Too many token requests. Please try again shortly.' });
    }

    const { config, missing } = readConfig(env);
    if (missing.length) {
      return res.status(503).json({
        error: 'Live voice is not configured',
        missing,
      });
    }

    // Production requires a paid, active subscription. Local development is
    // intentionally exempt so the feature can be exercised without editing the
    // existing subscription row.
    if (isProduction) {
      let subscription;
      try {
        subscription = getSubscription();
      } catch (err) {
        logger.error('Voice token: subscription lookup failed:', err);
        return res.status(503).json({ error: 'Subscription status is unavailable' });
      }
      if (!isEntitled(subscription)) {
        return res.status(403).json({
          error: 'An active Pro or Premium subscription is required for live voice',
        });
      }
    }

    const validation = validateReportPayload(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const roomName = randomId('celestial-voice');
    const participantName = randomId('participant');

    contextStore.set(roomName, {
      reportType: validation.reportType,
      report: validation.report,
      createdAt: new Date(now()).toISOString(),
    });

    try {
      const accessToken = new AccessToken(config.apiKey, config.apiSecret, {
        identity: participantName,
        name: participantName,
        ttl: TOKEN_TTL,
      });
      accessToken.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
        // A browser only sends a microphone once the agent is in the room. It
        // never publishes camera or screen tracks; restricting the sources here
        // makes that a grant-level fact rather than a UI convention.
        canPublishSources: [TrackSource.MICROPHONE],
      });
      accessToken.roomConfig = new RoomConfiguration({
        agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
      });

      const participantToken = await accessToken.toJwt();
      return res.json({
        serverUrl: config.livekitUrl,
        roomName,
        participantName,
        participantToken,
      });
    } catch (err) {
      contextStore.delete(roomName);
      // Never log the request body: it contains chart data. The message from
      // the SDK is sufficient for diagnosis.
      logger.error('Voice token generation failed:', err);
      return res.status(500).json({ error: 'Failed to create a voice token' });
    }
  });

  // Server-to-server only. The Python worker presents the internal key; the
  // browser never sees it and never calls this route.
  router.get('/voice/context/:roomName', (req, res) => {
    res.set('Cache-Control', 'no-store');

    const { config, missing } = readConfig(env);
    if (missing.includes('VOICE_INTERNAL_API_KEY')) {
      return res.status(503).json({ error: 'Live voice is not configured' });
    }

    const providedKey = req.get('x-voice-internal-key');
    if (!secureEquals(providedKey, config.internalKey)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { roomName } = req.params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(roomName)) {
      return res.status(400).json({ error: 'Invalid room name' });
    }

    const entry = contextStore.get(roomName);
    if (!entry) {
      return res.status(404).json({ error: 'Report context not found or expired' });
    }

    // Deliberately no logging here: this response is the natal chart.
    return res.json({
      roomName,
      reportType: entry.reportType,
      report: entry.report,
      expiresAt: new Date(entry.expiresAt).toISOString(),
    });
  });

  // Express body-parser errors for the small token payload must be JSON, not
  // the default HTML page, and 413 must remain distinguishable from 400.
  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Report payload is too large' });
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
    return next(err);
  });

  return router;
}
