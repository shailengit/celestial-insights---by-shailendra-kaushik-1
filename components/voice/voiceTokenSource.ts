import { TokenSource } from 'livekit-client';
import type { AudioCaptureOptions } from 'livekit-client';
import type { CompatibilityData, HoroscopeData } from '../../types';

/** Frontend connection plumbing for one active report. Chart data is sent only
 * in the same-origin request body; it is never placed in a URL or JWT. */
export type VoiceReportContext = HoroscopeData | CompatibilityData;

export const VOICE_TOKEN_ENDPOINT = '/api/livekit/token';
export const CELESTIAL_AGENT_NAME = 'celestial-astrologer';

/** Browser echo cancellation keeps full-duplex barge-in usable on speakers. */
export const VOICE_AUDIO_CAPTURE_OPTIONS: AudioCaptureOptions = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

/** useSession may prefetch and then fetch again on start. Reuse the just-issued
 * token briefly so one click does not allocate two rooms. */
export const TOKEN_REUSE_WINDOW_MS = 10_000;

export interface VoiceTokenResponse {
  serverUrl: string;
  participantToken: string;
}

export function inferReportType(context: VoiceReportContext): 'horoscope' | 'compatibility' {
  return 'overallScore' in context ? 'compatibility' : 'horoscope';
}

async function readErrorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  if (text) {
    try {
      const parsed = JSON.parse(text) as { error?: unknown };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Fall through to a non-JSON response.
    }
    return text.trim();
  }
  return `Voice token request failed (${response.status})`;
}

async function requestVoiceToken(context: VoiceReportContext): Promise<VoiceTokenResponse> {
  const response = await fetch(VOICE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    credentials: 'same-origin',
    body: JSON.stringify({
      reportType: inferReportType(context),
      report: context,
    }),
  });

  if (!response.ok) throw new Error(await readErrorMessage(response));

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('The voice service returned an unreadable token response.');
  }

  const body = data as { serverUrl?: unknown; participantToken?: unknown } | null;
  if (
    !body ||
    typeof body.serverUrl !== 'string' ||
    !body.serverUrl ||
    typeof body.participantToken !== 'string' ||
    !body.participantToken
  ) {
    throw new Error('The voice service returned an incomplete token response.');
  }

  return { serverUrl: body.serverUrl, participantToken: body.participantToken };
}

/** A new source is created for every Start, so a previous report's cached token
 * cannot leak into a later call. */
export function createVoiceTokenSource(context: VoiceReportContext) {
  let cached: VoiceTokenResponse | null = null;
  let cachedAt = 0;
  let inflight: Promise<VoiceTokenResponse> | null = null;

  const load = (): Promise<VoiceTokenResponse> => {
    if (cached && Date.now() - cachedAt < TOKEN_REUSE_WINDOW_MS) {
      return Promise.resolve(cached);
    }
    if (inflight) return inflight;

    inflight = requestVoiceToken(context)
      .then((response) => {
        cached = response;
        cachedAt = Date.now();
        return response;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  };

  return TokenSource.custom(async () => load());
}
