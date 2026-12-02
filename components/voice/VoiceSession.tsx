import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConnectionState, Room } from 'livekit-client';
import {
  RoomAudioRenderer,
  SessionProvider,
  StartAudio,
  useLocalParticipant,
  useSession,
  useSessionContext,
  useTranscriptions,
  useVoiceAssistant,
  type UseSessionReturn,
} from '@livekit/components-react';
import {
  CELESTIAL_AGENT_NAME,
  VOICE_AUDIO_CAPTURE_OPTIONS,
  createVoiceTokenSource,
  type VoiceReportContext,
} from './voiceTokenSource';
import { transcriptionsToRows, type VoiceTranscriptRow } from './chatTranscript';
import { describeVoiceError, voiceStatusLabel } from './voiceStatus';

export interface VoiceSessionProps {
  context: VoiceReportContext;
  isVedic: boolean;
  onConnectedChange: (connected: boolean) => void;
  onSendTextReady: (sender: ((text: string) => Promise<void>) | null) => void;
  onVoiceRows: (rows: VoiceTranscriptRow[]) => void;
  onEnded: () => void;
}

/**
 * One LiveKit voice session for the active report.
 *
 * This component is mounted only after the user presses Start. That keeps the
 * token request, microphone prompt, and room creation tied to an explicit
 * action. It is unmounted on End and whenever the report context changes; the
 * cleanup disconnects the room and aborts an in-flight start.
 */
export const VoiceSession: React.FC<VoiceSessionProps> = ({ context, ...contentProps }) => {
  const tokenSource = useMemo(() => createVoiceTokenSource(context), [context]);
  const room = useMemo(
    () => new Room({ audioCaptureDefaults: VOICE_AUDIO_CAPTURE_OPTIONS }),
    []
  );

  const session = useSession(tokenSource, {
    agentName: CELESTIAL_AGENT_NAME,
    room,
  });

  return (
    <SessionProvider session={session}>
      <RoomAudioRenderer />
      <VoiceSessionContent {...contentProps} session={session} room={room} />
    </SessionProvider>
  );
};

interface VoiceSessionContentProps
  extends Omit<VoiceSessionProps, 'context'> {
  session: UseSessionReturn;
  room: Room;
}

const VoiceSessionContent: React.FC<VoiceSessionContentProps> = ({
  isVedic,
  onConnectedChange,
  onSendTextReady,
  onVoiceRows,
  onEnded,
  session,
  room,
}) => {
  const { isConnected, connectionState } = useSessionContext();
  const { localParticipant, isMicrophoneEnabled, lastMicrophoneError } = useLocalParticipant();
  const { state: agentState } = useVoiceAssistant();
  const transcriptions = useTranscriptions();

  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const wasConnectedRef = useRef(false);

  // Keep the latest start function in a ref so the mount effect below has a
  // stable identity. In StrictMode the effect is set up, cleaned up, and set
  // up again; the second run must be able to start after the first was aborted.
  const startRef = useRef(session.start);
  startRef.current = session.start;

  const begin = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStarting(true);
    setError(null);

    try {
      await startRef.current({
        signal: controller.signal,
        tracks: {
          microphone: { enabled: true },
        },
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(describeVoiceError(err));
      }
    } finally {
      if (!controller.signal.aborted) setStarting(false);
    }
  }, []);

  useEffect(() => {
    void begin();
  }, [begin]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      // Use Room.disconnect() rather than session.end(): end() forces a fresh
      // token fetch, which would mint an orphan room context on the way out.
      void room.disconnect();
    };
  }, [room]);

  // Tell the parent whether typed input should go to the agent or to Ollama.
  useEffect(() => {
    onConnectedChange(isConnected);
  }, [isConnected, onConnectedChange]);

  // While connected, typed turns are sent on LiveKit's chat topic so the same
  // Gemini agent handles spoken and typed input. The sender is removed as soon
  // as the room disconnects, which sends the form back to the Ollama fallback.
  const sendText = useCallback(
    async (text: string) => {
      if (room.state !== ConnectionState.Connected) {
        throw new Error(
          'The voice connection is not ready. Wait for it to reconnect, or use the text reading.'
        );
      }
      await room.localParticipant.sendText(text, { topic: 'lk.chat' });
    },
    [room]
  );

  useEffect(() => {
    onSendTextReady(isConnected ? sendText : null);
    return () => onSendTextReady(null);
  }, [isConnected, sendText, onSendTextReady]);

  const localIdentity = localParticipant?.identity ?? null;
  const rows = useMemo(
    () => transcriptionsToRows(transcriptions, localIdentity),
    [transcriptions, localIdentity]
  );

  // The parent merges these into the single existing chat list. Transcriptions
  // are session-only and are never written to storage.
  useEffect(() => {
    onVoiceRows(rows);
  }, [rows, onVoiceRows]);

  useEffect(() => {
    if (lastMicrophoneError) {
      setError(describeVoiceError(lastMicrophoneError));
    }
  }, [lastMicrophoneError]);

  // An unexpected drop should be visible; a deliberate End aborts first and is
  // therefore excluded from this message.
  useEffect(() => {
    if (isConnected) {
      wasConnectedRef.current = true;
      return;
    }
    if (wasConnectedRef.current && !abortRef.current?.signal.aborted) {
      wasConnectedRef.current = false;
      setError(
        'The voice connection ended. Choose Try again, or continue with the text reading.'
      );
    }
  }, [isConnected]);

  const toggleMicrophone = async () => {
    setError(null);
    try {
      // Full spoken barge-in: this is the only place the microphone is muted,
      // and it only happens because the user asked. Agent speech never does it.
      await localParticipant.setMicrophoneEnabled(
        !isMicrophoneEnabled,
        VOICE_AUDIO_CAPTURE_OPTIONS
      );
    } catch (err) {
      setError(describeVoiceError(err, 'The microphone could not be toggled. Please try again.'));
    }
  };

  const endVoice = () => {
    // Stop any in-flight start, then let the parent unmount this component.
    // The unmount cleanup performs the single Room.disconnect(); calling
    // session.end() here would force another token fetch on the way out.
    abortRef.current?.abort();
    onEnded();
  };

  const status = voiceStatusLabel({
    active: true,
    starting,
    connectionState,
    agentState,
  });

  return (
    <div
      className={`rounded-lg border p-3 ${isVedic
        ? 'border-amber-500/25 bg-amber-500/[0.06]'
        : 'border-indigo-500/25 bg-indigo-500/[0.06]'
        }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p role="status" aria-live="polite" className="text-xs leading-relaxed text-slate-200">
            <span className="font-semibold">Voice: {status.label}.</span>{' '}
            <span className="text-slate-400">{status.detail}</span>{' '}
            <span className="text-slate-400">
              {isMicrophoneEnabled ? 'Microphone is on.' : 'Microphone is muted.'}
            </span>
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            The microphone stays on while the astrologer speaks, so you can interrupt
            naturally. Headphones give the cleanest barge-in.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 sm:justify-end">
          <button
            type="button"
            onClick={() => void toggleMicrophone()}
            aria-pressed={!isMicrophoneEnabled}
            className={controlClasses(isVedic)}
          >
            {isMicrophoneEnabled ? 'Mute microphone' : 'Unmute microphone'}
          </button>
          <button
            type="button"
            onClick={endVoice}
            className={controlClasses(isVedic)}
          >
            End voice
          </button>
        </div>
      </div>

      <StartAudio
        label="Enable voice audio"
        className={`mt-2 rounded-md border px-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 ${isVedic
          ? 'border-amber-500/30 bg-amber-500/10 text-amber-100 focus:ring-amber-500'
          : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-100 focus:ring-indigo-500'
          }`}
      />

      {error && (
        <div
          role="alert"
          className="mt-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs leading-relaxed text-red-200"
        >
          <p>{error}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {isConnected ? (
              <button
                type="button"
                onClick={() => setError(null)}
                className={controlClasses(isVedic)}
              >
                Dismiss
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void begin()}
                className={controlClasses(isVedic)}
              >
                Try again
              </button>
            )}
            <button
              type="button"
              onClick={endVoice}
              className={controlClasses(isVedic)}
            >
              Use text chat instead
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

function controlClasses(isVedic: boolean): string {
  return `rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-50 ${isVedic
    ? 'border-amber-500/30 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20 focus:ring-amber-500'
    : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-100 hover:bg-indigo-500/20 focus:ring-indigo-500'
    }`;
}
