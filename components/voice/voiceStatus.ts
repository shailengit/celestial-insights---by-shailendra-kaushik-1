/**
 * Text for the voice status line and for actionable failures.
 *
 * Everything here is deliberately plain text: the connection state is never
 * conveyed by colour alone, and an error always tells the user what to do next.
 */

export type VoiceStatusLabel =
  | 'Voice off'
  | 'Connecting'
  | 'Reconnecting'
  | 'Listening'
  | 'Thinking'
  | 'Speaking'
  | 'Connected'
  | 'Disconnected'
  | 'Astrologer unavailable';

export interface VoiceStatusDescription {
  label: VoiceStatusLabel;
  detail: string;
}

export interface VoiceStatusInput {
  active: boolean;
  starting?: boolean;
  connectionState: string;
  agentState?: string;
}

export function voiceStatusLabel({
  active,
  starting = false,
  connectionState,
  agentState,
}: VoiceStatusInput): VoiceStatusDescription {
  if (!active) {
    return {
      label: 'Voice off',
      detail: 'Typed messages use the text reading and work without a microphone.',
    };
  }

  if (starting) {
    return {
      label: 'Connecting',
      detail: 'Requesting microphone access and joining the astrologer.',
    };
  }

  switch (connectionState) {
    case 'connecting':
      return {
        label: 'Connecting',
        detail: 'Joining the voice room. Your microphone will be requested shortly.',
      };
    case 'reconnecting':
    case 'signalReconnecting':
      return {
        label: 'Reconnecting',
        detail: 'The voice connection was interrupted. Trying to restore it now.',
      };
    case 'disconnected':
      return {
        label: 'Disconnected',
        detail: 'Voice is not connected. Choose Try again to reconnect, or use text chat.',
      };
    default:
      break;
  }

  switch (agentState) {
    case 'listening':
    case 'idle':
      return {
        label: 'Listening',
        detail: 'Speak naturally, or type below. You can interrupt at any time.',
      };
    case 'thinking':
      return {
        label: 'Thinking',
        detail: 'The astrologer is considering your chart.',
      };
    case 'speaking':
      return {
        label: 'Speaking',
        detail: 'The astrologer is speaking. Speak or type at any time to interrupt.',
      };
    case 'initializing':
    case 'connecting':
    case 'pre-connect-buffering':
      return {
        label: 'Connecting',
        detail: 'Waiting for the astrologer to join the room.',
      };
    case 'failed':
      return {
        label: 'Astrologer unavailable',
        detail: 'The astrologer could not join. Choose Try again, or continue with the text reading.',
      };
    case 'disconnected':
      return {
        label: 'Disconnected',
        detail: 'The astrologer left the room. Choose Try again, or continue with the text reading.',
      };
    default:
      return {
        label: 'Connected',
        detail: 'Speak naturally, or type below. You can interrupt at any time.',
      };
  }
}

function errorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    return String((error as { name?: unknown }).name ?? '');
  }
  return '';
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return '';
}

/**
 * Turn a browser, LiveKit, or token-server failure into something the user can
 * act on. Report data never reaches this function - only the error itself.
 */
export function describeVoiceError(
  error: unknown,
  fallback: string = 'The voice session could not start. Check your microphone and connection, then try again.'
): string {
  const name = errorName(error);
  const message = errorMessage(error);
  const combined = `${name} ${message}`;

  if (/NotAllowedError|PermissionDeniedError|permission (was )?denied/i.test(combined)) {
    return 'Microphone access was blocked. Allow microphone permission for this site in your browser settings, then choose Try again.';
  }

  if (/NotFoundError|DevicesNotFoundError|requested device not found|no microphone/i.test(combined)) {
    return 'No microphone was found. Connect a microphone, then choose Try again.';
  }

  if (/NotReadableError|TrackStartError|could not start audio source/i.test(combined)) {
    return 'The microphone could not be started. Close any other app using it, then choose Try again.';
  }

  if (/not configured/i.test(message)) {
    return 'Live voice is not configured on this server. Add the LiveKit settings, restart the server, then try again.';
  }

  if (/token|Failed to fetch|NetworkError|Load failed|network/i.test(message)) {
    return `Could not reach the voice service${message ? `: ${message}` : ''}. Check that the server is running and try again.`;
  }

  return message.trim() || fallback;
}
