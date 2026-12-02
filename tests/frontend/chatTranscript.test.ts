import { describe, expect, it } from 'vitest';
import type { TextStreamData } from '@livekit/components-react';
import {
  MAX_CHAT_ENTRIES,
  mergeConversation,
  mergeVoiceRows,
  transcriptionsToRows,
  type ChatEntry,
  type VoiceTranscriptRow,
} from '../../components/voice/chatTranscript';

function entry(
  author: ChatEntry['author'],
  text: string,
  timestamp: number,
  origin: ChatEntry['origin'] = 'system'
): ChatEntry {
  return {
    id: `${origin}-${timestamp}-${text}`,
    author,
    text,
    timestamp,
    origin,
  };
}

function transcription({
  identity,
  id,
  text,
  timestamp,
  segmentId,
}: {
  identity: string;
  id: string;
  text: string;
  timestamp: number;
  segmentId?: string;
}): TextStreamData {
  return {
    text,
    participantInfo: { identity },
    streamInfo: {
      id,
      topic: 'lk.transcription',
      timestamp,
      mimeType: 'text/plain',
      encryptionType: 0,
      attributes: segmentId ? { 'lk.segment_id': segmentId } : undefined,
    },
  } as unknown as TextStreamData;
}

function voiceRow(
  id: string,
  text: string,
  isUser: boolean,
  timestamp: number
): VoiceTranscriptRow {
  return { id, text, isUser, timestamp, topic: 'lk.transcription' };
}

describe('transcriptionsToRows', () => {
  it('keeps the earliest time for a segment so a finalized question stays before its answer', () => {
    const rows = transcriptionsToRows(
      [
        // The final update of the user's utterance arrives after the answer has
        // started, with the same segment id but a later stream timestamp.
        transcription({
          identity: 'local-user',
          id: 'question-final',
          text: 'What does my Moon say?',
          timestamp: 3_000,
          segmentId: 'SG_question',
        }),
        transcription({
          identity: 'agent-1',
          id: 'answer',
          text: 'Your Moon is in Libra.',
          timestamp: 2_500,
          segmentId: 'SG_answer',
        }),
        transcription({
          identity: 'local-user',
          id: 'question-first',
          text: 'What does my Moon',
          timestamp: 1_000,
          segmentId: 'SG_question',
        }),
      ],
      'local-user'
    );

    const question = rows.find((row) => row.isUser);
    const answer = rows.find((row) => !row.isUser);
    expect(question?.timestamp).toBe(1_000);
    expect(question?.timestamp).toBeLessThan(answer?.timestamp ?? 0);

    expect(mergeConversation([], rows).map((row) => row.text)).toEqual([
      'What does my Moon say?',
      'Your Moon is in Libra.',
    ]);
  });

  it('classifies user and agent rows by the local participant identity', () => {
    const rows = transcriptionsToRows(
      [
        transcription({
          identity: 'local-user',
          id: 'user-stream',
          text: 'Tell me about Mars.',
          timestamp: 1_000,
        }),
        transcription({
          identity: 'agent-1',
          id: 'agent-stream',
          text: 'Mars is moving through your tenth house.',
          timestamp: 2_000,
        }),
      ],
      'local-user'
    );

    expect(rows.map((row) => row.isUser)).toEqual([true, false]);
    expect(rows.map((row) => row.text)).toEqual([
      'Tell me about Mars.',
      'Mars is moving through your tenth house.',
    ]);
  });

  it('updates a partial transcription in place using its segment id', () => {
    const partial = transcriptionsToRows(
      [
        transcription({
          identity: 'local-user',
          id: 'stream-1',
          segmentId: 'segment-7',
          text: 'Tell me about',
          timestamp: 1_000,
        }),
      ],
      'local-user'
    );

    const final = transcriptionsToRows(
      [
        transcription({
          identity: 'local-user',
          id: 'stream-2',
          segmentId: 'segment-7',
          text: 'Tell me about Mars.',
          timestamp: 1_200,
        }),
      ],
      'local-user'
    );

    expect(partial).toHaveLength(1);
    expect(final).toHaveLength(1);
    expect(final[0].id).toBe(partial[0].id);
    expect(final[0].text).toBe('Tell me about Mars.');
  });

  it('drops empty partials and keeps the latest text for a repeated stream id', () => {
    const rows = transcriptionsToRows(
      [
        transcription({ identity: 'agent', id: 'a', text: 'One', timestamp: 1 }),
        transcription({ identity: 'agent', id: 'a', text: 'One two', timestamp: 1 }),
        transcription({ identity: 'agent', id: 'b', text: '   ', timestamp: 2 }),
      ],
      null
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe('One two');
    expect(rows[0].isUser).toBe(false);
  });
});

describe('mergeVoiceRows', () => {
  it('replaces partial rows by id instead of appending a duplicate', () => {
    const previous = [
      voiceRow('local:segment-1', 'The moon', true, 1_000),
      voiceRow('agent:segment-2', 'is in Pisces', false, 2_000),
    ];
    const incoming = [
      voiceRow('local:segment-1', 'The moon is in Pisces', true, 1_000),
    ];

    const merged = mergeVoiceRows(previous, incoming);

    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({
      id: 'local:segment-1',
      text: 'The moon is in Pisces',
      isUser: true,
    });
    expect(merged[1].text).toBe('is in Pisces');
  });

  it('keeps the earliest timestamp when a later snapshot updates the text', () => {
    const previous = [voiceRow('local:question', 'What does my moon', true, 1_000)];
    const incoming = [voiceRow('local:question', 'What does my moon sign say?', true, 3_000)];

    const merged = mergeVoiceRows(previous, incoming);

    expect(merged[0].text).toBe('What does my moon sign say?');
    expect(merged[0].timestamp).toBe(1_000);
  });

 it('keeps existing rows when a later session emits an empty snapshot', () => {
    const previous = [voiceRow('local:1', 'A spoken turn', true, 10)];

    expect(mergeVoiceRows(previous, [])).toBe(previous);
  });

  it('keeps the newest rows when the cap is exceeded', () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      voiceRow(`row-${index}`, `turn ${index}`, index % 2 === 0, index)
    );

    const merged = mergeVoiceRows([], many, 3);

    expect(merged.map((row) => row.text)).toEqual(['turn 5', 'turn 6', 'turn 7']);
  });
});

describe('mergeConversation', () => {
  it('merges Ollama turns, typed turns, speech, and agent transcriptions in order', () => {
    const base = [
      entry('ai', 'Hello Ada!', 1_000, 'system'),
      entry('user', 'What about Venus?', 2_000, 'live-typed'),
    ];
    const voice = [
      voiceRow('local:speech-1', 'And Mars?', true, 2_500),
      voiceRow('agent:segment-1', 'Venus is strong in your chart.', false, 3_000),
    ];

    const merged = mergeConversation(base, voice);

    expect(merged.map((row) => row.text)).toEqual([
      'Hello Ada!',
      'What about Venus?',
      'And Mars?',
      'Venus is strong in your chart.',
    ]);
    expect(merged.map((row) => row.author)).toEqual(['ai', 'user', 'user', 'ai']);
  });

  it('suppresses a transcription that echoes a locally typed LiveKit turn', () => {
    const base = [entry('user', 'What about Venus?', 5_000, 'live-typed')];
    const voice = [
      voiceRow('local:echo', '  What   about Venus? ', true, 5_400),
      voiceRow('agent:reply', 'Venus is exalted.', false, 6_000),
    ];

    const merged = mergeConversation(base, voice);

    expect(merged.filter((row) => /venus/i.test(row.text))).toHaveLength(2);
    expect(merged.find((row) => row.text === 'What about Venus?')).toBeTruthy();
    expect(merged.find((row) => row.text === 'Venus is exalted.')).toBeTruthy();
  });

  it('does not treat a genuinely different spoken turn as a typed echo', () => {
    const base = [entry('user', 'What about Venus?', 5_000, 'live-typed')];
    const voice = [voiceRow('local:speech', 'What about Mercury?', true, 5_200)];

    const merged = mergeConversation(base, voice);

    expect(merged.map((row) => row.text)).toEqual([
      'What about Venus?',
      'What about Mercury?',
    ]);
  });

  it('sorts stably for equal timestamps and caps the rendered list at 200', () => {
    const tied = mergeConversation(
      [entry('ai', 'first', 1_000), entry('user', 'second', 1_000)],
      [voiceRow('voice:1', 'third', true, 1_000)]
    );
    expect(tied.map((row) => row.text)).toEqual(['first', 'second', 'third']);

    const many = Array.from({ length: MAX_CHAT_ENTRIES + 5 }, (_, index) =>
      entry('ai', `message ${index}`, index)
    );
    const capped = mergeConversation(many, []);

    expect(capped).toHaveLength(MAX_CHAT_ENTRIES);
    expect(capped[0].text).toBe('message 5');
    expect(capped[capped.length - 1].text).toBe(`message ${MAX_CHAT_ENTRIES + 4}`);
  });
});
