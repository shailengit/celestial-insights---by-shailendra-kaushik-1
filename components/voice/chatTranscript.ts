import type { TextStreamData } from '@livekit/components-react';

/**
 * The chat panel shows one list made of three sources:
 *
 *   1. the base conversation - the greeting plus either Ollama turns (offline
 *      text fallback) or typed turns sent to the LiveKit agent;
 *   2. recognised speech from the local participant;
 *   3. the agent's output transcriptions.
 *
 * LiveKit emits a text stream repeatedly while it is still being recognised and
 * again when it is final. Every emit for the same utterance shares a stream or
 * segment id, so rows are keyed on that id and replaced in place. Nothing here
 * touches storage: the merged list only lives in React state.
 */

/** Hard cap so a long call cannot grow the rendered list without bound. */
export const MAX_CHAT_ENTRIES = 200;

/** Keep a little more raw voice history than we render, so an update to a row
 * just above the visible cap can still be applied before it is trimmed. */
export const MAX_VOICE_ROWS = 250;

/**
 * A typed LiveKit message and an environment echo of it can be a few seconds
 * apart. Matching text inside this window is treated as the same turn.
 */
export const TYPED_ECHO_WINDOW_MS = 15_000;

export type ChatEntryOrigin = 'system' | 'ollama' | 'live-typed' | 'voice';

export interface ChatEntry {
  id: string;
  author: 'user' | 'ai' | 'error';
  text: string;
  timestamp: number;
  origin: ChatEntryOrigin;
}

/** A transcription already classified as the user's or the agent's speech. */
export interface VoiceTranscriptRow {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: number;
  topic?: string;
}

let entrySequence = 0;

export function createChatEntry(
  author: ChatEntry['author'],
  text: string,
  origin: ChatEntryOrigin,
  timestamp: number = Date.now()
): ChatEntry {
  entrySequence += 1;
  return {
    id: `${origin}-${timestamp}-${entrySequence}`,
    author,
    text,
    timestamp,
    origin,
  };
}

export function normalizeChatText(text: string): string {
  return String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Convert LiveKit's text streams into stable rows.
 *
 * The participant identity decides the speaker: LiveKit reports the local
 * participant's own speech and transcriptions with its identity, so a row is a
 * user row exactly when that identity matches. Agent rows are everything else.
 *
 * The key prefers `lk.segment_id` because a single utterance can arrive as
 * several streams whose `streamInfo.id` changes between partial and final
 * events. Falling back to the stream id keeps non-segmented streams stable too.
 */
export function transcriptionsToRows(
  transcriptions: TextStreamData[],
  localIdentity: string | null
): VoiceTranscriptRow[] {
  const rows = new Map<string, VoiceTranscriptRow>();

  for (const transcription of transcriptions) {
    const text = String(transcription.text ?? '').trim();
    if (!text) continue;

    const streamInfo = transcription.streamInfo;
    const identity = transcription.participantInfo?.identity ?? '';
    const segmentId = streamInfo?.attributes?.['lk.segment_id'];
    const streamId = streamInfo?.id || String(streamInfo?.timestamp ?? 0);
    const id = `${identity}:${segmentId || streamId}`;
    const timestamp = streamInfo?.timestamp ?? 0;

    // A segment is published repeatedly: the first partial arrives early, the
    // final text later. Keep the later TEXT but the earliest TIME, so sorting
    // by time puts the question before the answer it prompted.
    const existing = rows.get(id);
    const textIsNewer =
      !existing ||
      timestamp === 0 ||
      existing.timestamp === 0 ||
      timestamp >= existing.timestamp;
    const mergedTimestamp =
      existing && existing.timestamp > 0 && timestamp > 0
        ? Math.min(existing.timestamp, timestamp)
        : existing?.timestamp || timestamp;

    rows.set(id, {
      id,
      text: textIsNewer ? text : existing.text,
      isUser: Boolean(localIdentity) && identity === localIdentity,
      timestamp: mergedTimestamp,
      topic: streamInfo?.topic,
    });
  }

  return Array.from(rows.values()).sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * Merge a fresh transcription snapshot into the rows already shown.
 *
 * Merging rather than replacing lets a finished call keep its transcript while
 * a later call in the same report starts with an empty transcription stream.
 * Rows still present update in place under the same id; an empty incoming
 * snapshot leaves the existing rows untouched.
 */
export function mergeVoiceRows(
  previous: VoiceTranscriptRow[],
  incoming: VoiceTranscriptRow[],
  maxRows: number = MAX_VOICE_ROWS
): VoiceTranscriptRow[] {
  if (incoming.length === 0) return previous;

  const rows = new Map<string, VoiceTranscriptRow>();
  for (const row of previous) rows.set(row.id, row);
  for (const row of incoming) {
    const existing = rows.get(row.id);
    if (!existing) {
      rows.set(row.id, row);
      continue;
    }
    // Newer snapshot wins the text, but the FIRST time this segment was seen
    // wins the timestamp: final updates can arrive after the answer starts.
    const timestamp =
      existing.timestamp > 0 && row.timestamp > 0
        ? Math.min(existing.timestamp, row.timestamp)
        : existing.timestamp || row.timestamp;
    rows.set(row.id, { ...row, timestamp });
  }

  return Array.from(rows.values())
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-maxRows);
}

function isEchoedTypedRow(
  row: VoiceTranscriptRow,
  typedRows: ChatEntry[],
  echoWindowMs: number
): boolean {
  if (!row.isUser) return false;
  const text = normalizeChatText(row.text);
  if (!text) return false;

  return typedRows.some(
    (entry) =>
      normalizeChatText(entry.text) === text &&
      Math.abs(entry.timestamp - row.timestamp) <= echoWindowMs
  );
}

export interface MergeConversationOptions {
  maxEntries?: number;
  echoWindowMs?: number;
}

/**
 * Combine the base conversation and voice rows into the one list the panel
 * renders. The sort is by capture time and keeps insertion order for ties, so
 * a greeting or a typed turn never jumps behind an equally-stamped stream.
 */
export function mergeConversation(
  baseEntries: ChatEntry[],
  voiceRows: VoiceTranscriptRow[],
  options: MergeConversationOptions = {}
): ChatEntry[] {
  const { maxEntries = MAX_CHAT_ENTRIES, echoWindowMs = TYPED_ECHO_WINDOW_MS } = options;
  const typedRows = baseEntries.filter(
    (entry) => entry.author === 'user' && entry.origin === 'live-typed'
  );

  const merged: ChatEntry[] = [...baseEntries];

  for (const row of voiceRows) {
    const text = String(row.text ?? '').trim();
    if (!text) continue;
    if (isEchoedTypedRow(row, typedRows, echoWindowMs)) continue;

    merged.push({
      id: `voice-${row.id}`,
      author: row.isUser ? 'user' : 'ai',
      text,
      timestamp: row.timestamp,
      origin: 'voice',
    });
  }

  return merged
    .sort((a, b) => (a.timestamp === b.timestamp ? 0 : a.timestamp - b.timestamp))
    .slice(-maxEntries);
}
