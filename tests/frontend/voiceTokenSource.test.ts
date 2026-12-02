import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('livekit-client', () => ({
  // The real TokenSource.custom wraps the function in a cached source. These
  // tests exercise the request/caching logic of our custom function directly.
  TokenSource: { custom: vi.fn((fn: unknown) => fn) },
}));

import {
  createVoiceTokenSource,
  inferReportType,
  type VoiceReportContext,
} from '../../components/voice/voiceTokenSource';
import type {
  CompatibilityData,
  HoroscopeData,
} from '../../types';

const horoscope = {
  name: 'Ada',
  astrologySystem: 'Western',
} as HoroscopeData;

const compatibility = {
  overallScore: 78,
  person1: { name: 'Ada' },
  person2: { name: 'Charles' },
} as CompatibilityData;

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function tokenFunction(context: VoiceReportContext) {
  return createVoiceTokenSource(context) as unknown as () => Promise<{
    serverUrl: string;
    participantToken: string;
  }>;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createVoiceTokenSource', () => {
  it('POSTs the report context to the same-origin token route and returns only connection credentials', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        serverUrl: 'wss://voice.example.test',
        roomName: 'celestial-voice-room',
        participantName: 'participant-1',
        participantToken: 'header.payload.signature',
      })
    );

    const response = await tokenFunction(horoscope)();

    expect(response).toEqual({
      serverUrl: 'wss://voice.example.test',
      participantToken: 'header.payload.signature',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/livekit/token');
    expect(init).toMatchObject({
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
    });
    expect(JSON.parse(init.body)).toEqual({ reportType: 'horoscope', report: horoscope });
  });

  it('infers horoscope and compatibility report types', async () => {
    expect(inferReportType(horoscope)).toBe('horoscope');
    expect(inferReportType(compatibility)).toBe('compatibility');

    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        serverUrl: 'wss://voice.example.test',
        participantToken: 'header.payload.signature',
      })
    );

    await tokenFunction(compatibility)();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      reportType: 'compatibility',
      report: compatibility,
    });
  });

  it('reuses a just-issued token so the prefetch and start do not mint two rooms', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        serverUrl: 'wss://voice.example.test',
        participantToken: 'header.payload.signature',
      })
    );

    const source = tokenFunction(horoscope);
    await source();
    await source();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('surfaces report validation errors without retrying', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, {
        error: 'report.planetaryPositions must be an array of 1 to 64 positions',
      })
    );

    await expect(tokenFunction(horoscope)()).rejects.toThrow(
      /planetaryPositions/
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects an incomplete token response instead of connecting with it', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { serverUrl: 'wss://voice.example.test' })
    );

    await expect(tokenFunction(horoscope)()).rejects.toThrow(
      /incomplete token response/i
    );
  });
});
