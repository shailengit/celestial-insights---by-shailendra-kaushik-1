/**
 * Daily transit forecast for a stored birth profile.
 *
 * Deliberately contains no interpretation and no LLM. It returns what is
 * astronomically true today relative to the natal chart, so that the caller
 * (Jarvis) can phrase it, personalise it, and say "I couldn't reach the chart"
 * honestly when this is unavailable. A generated reading baked in here would be
 * a second, competing voice.
 *
 * The whole computation is `computeChart` run twice - once for birth, once for
 * now - and then compared. astronomy-engine already does the hard part.
 */

import { computeChart } from './ephemeris.js';
import { computeBirthUtc } from './birthTime.js';

/** Major aspects only. Orbs are wider for the luminaries, which is conventional. */
const ASPECTS = [
  { name: 'conjunction', angle: 0, orb: 8 },
  { name: 'sextile', angle: 60, orb: 4 },
  { name: 'square', angle: 90, orb: 6 },
  { name: 'trine', angle: 120, orb: 6 },
  { name: 'opposition', angle: 180, orb: 8 },
];

/** Bodies worth tracking as transits. The nodes move slowly and add noise. */
const TRANSITING = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
const NATAL_POINTS = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Ascendant', 'Midheaven'];

const PHASES = [
  { name: 'New Moon', at: 0 },
  { name: 'Waxing Crescent', at: 45 },
  { name: 'First Quarter', at: 90 },
  { name: 'Waxing Gibbous', at: 135 },
  { name: 'Full Moon', at: 180 },
  { name: 'Waning Gibbous', at: 225 },
  { name: 'Last Quarter', at: 270 },
  { name: 'Waning Crescent', at: 315 },
];

function norm360(deg) {
  return ((deg % 360) + 360) % 360;
}

/** Smaller angle between two longitudes, 0-180. */
function separation(a, b) {
  const d = Math.abs(norm360(a) - norm360(b)) % 360;
  return d > 180 ? 360 - d : d;
}

function phaseFor(sunLon, moonLon) {
  const angle = norm360(moonLon - sunLon);
  let best = PHASES[0];
  let bestDelta = 999;
  for (const p of PHASES) {
    const delta = Math.abs(angle - p.at);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = p;
    }
  }
  // Illumination: 0 at new moon, 1 at full.
  const illumination = (1 - Math.cos((angle * Math.PI) / 180)) / 2;
  return { name: best.name, angle, illumination };
}

function rowBy(rows, planet) {
  return rows.find((r) => r.planet === planet) || null;
}

/**
 * @param {object} profile  a row from the profiles table
 * @param {Date}   [at]     the moment to forecast for; defaults to now
 * @returns {object} plain JSON, safe to hand to a panel or an agent tool
 */
export function dailyForecast(profile, at = new Date()) {
  const { dob, time, timezone, lat, lon } = profile;

  if (!dob || !time || lat === null || lat === undefined || lon === null || lon === undefined) {
    const err = new Error('profile needs dob, time, lat and lon');
    err.code = 'INCOMPLETE_PROFILE';
    throw err;
  }

  const birthUtc = computeBirthUtc(dob, time, timezone);

  // Missing timezone vs missing coordinates are deliberately different failures.
  //
  // No coordinates means no chart at all - astronomy-engine cannot place an
  // ascendant - so `dailyForecast` throws INCOMPLETE_PROFILE and the route
  // answers 422. Loud and unambiguous.
  //
  // No timezone is the dangerous one: the chart still computes, the Sun and Moon
  // are roughly right, and only the rising sign and house cusps are wrong. For a
  // Delhi birth that is 5h30m, and it moves the ascendant from Taurus to Leo with
  // nothing to show for it. So it returns a warning and `reliable: false` rather
  // than either throwing or passing itself off as a sound chart.
  const warnings = [];
  if (!timezone) {
    warnings.push(
      'No birth timezone stored: the birth time was treated as UTC. The rising ' +
      'sign and house cusps are unreliable until a timezone is set. The Sun and ' +
      'Moon signs are usually still correct.'
    );
  }

  // The natal chart. `lat`/`lon` also fix the ascendant, which is why a profile
  // without coordinates cannot produce a valid forecast.
  const natal = computeChart({ birthUtc, lat: Number(lat), lon: Number(lon) });
  const now = computeChart({ birthUtc: at.toISOString(), lat: Number(lat), lon: Number(lon) });

  // Vedic profiles read sidereal positions; Western ones read tropical.
  // The system lives in the profile's `data` JSON blob, not a top-level column,
  // so read it the same way the POST /api/profiles handler does.
  const system = String(
    profile.system || (profile.data && profile.data.astrologySystem) || 'Western'
  );
  const vedic = system.toLowerCase() === 'vedic';
  const key = vedic ? 'siderealLongitude' : 'tropicalLongitude';
  const signKey = vedic ? 'siderealSign' : 'sign';

  const natalMoon = rowBy(natal.planets, 'Moon');
  const nowSun = rowBy(now.planets, 'Sun');
  const nowMoon = rowBy(now.planets, 'Moon');

  const transits = [];
  for (const body of TRANSITING) {
    const t = rowBy(now.planets, body);
    if (!t) continue;
    for (const point of NATAL_POINTS) {
      const n = point === 'Ascendant' ? natal.ascendant
        : point === 'Midheaven' ? natal.midheaven
          : rowBy(natal.planets, point);
      if (!n) continue;
      const sep = separation(t[key], n[key]);
      for (const a of ASPECTS) {
        const orb = Math.abs(sep - a.angle);
        if (orb <= a.orb) {
          transits.push({
            body,
            aspect: a.name,
            to: point,
            orb: Number(orb.toFixed(2)),
            // Tighter orbs are the ones worth mentioning.
            exact: orb <= 1.5,
          });
          break;
        }
      }
    }
  }
  // Tightest first: the agent should lead with the sharpest contact.
  transits.sort((x, y) => x.orb - y.orb);

  const phase = phaseFor(nowSun ? nowSun.tropicalLongitude : 0, nowMoon ? nowMoon.tropicalLongitude : 0);

  const natalSummary = {
    sun: natal.planets.find((p) => p.planet === 'Sun') || null,
    moon: natalMoon,
    ascendant: natal.ascendant,
    nakshatra: natal.moonNakshatra,
  };

  /** A plain factual line. The caller phrases it; this only states the sky. */
  const facts = [
    `Moon in ${nowMoon ? nowMoon[signKey] : 'unknown'}`,
    `${phase.name}`,
    natalMoon ? `natal Moon in ${natalMoon[signKey]}` : null,
  ].filter(Boolean);

  return {
    ok: true,
    system,
    forDate: at.toISOString().slice(0, 10),
    generatedAt: at.toISOString(),
    birthUtc,
    moon: {
      sign: nowMoon ? nowMoon.sign : null,
      siderealSign: nowMoon ? nowMoon.siderealSign : null,
      nakshatra: now ? now.moonNakshatra : null,
      phase: phase.name,
      illumination: Number(phase.illumination.toFixed(3)),
    },
    natal: natalSummary,
    transits: transits.slice(0, 12),
    /** Non-fatal problems with the stored profile. Empty when the chart is sound. */
    warnings,
    /** True only when the chart can be trusted for houses and rising sign. */
    reliable: warnings.length === 0,
    summary: facts.join(' · '),
  };
}
