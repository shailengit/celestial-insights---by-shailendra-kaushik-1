import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TextStreamData } from '@livekit/components-react';
import { Chatbot } from '../../components/Chatbot';
import type { HoroscopeData } from '../../types';

/**
 * These tests stand in for LiveKit's hooks and client, not for the Chatbot's
 * own helpers. That lets the real VoiceSession wiring run: Start mounts the
 * provider, the session reports its connection, the sender is registered, and
 * the form either reaches room.localParticipant.sendText or the Ollama path.
 */
const lk = vi.hoisted(() => {
  const room = {
    state: 'disconnected',
    localParticipant: {
      sendText: vi.fn(),
    },
    disconnect: vi.fn(),
  };

  const session = {
    room,
    start: vi.fn(),
    end: vi.fn(),
    isConnected: false,
    connectionState: 'disconnected',
    waitUntilConnected: vi.fn(),
    waitUntilDisconnected: vi.fn(),
    prepareConnection: vi.fn(),
    setEncryptionEnabled: vi.fn(),
  };

  return {
    room,
    session,
    localParticipant: {
      identity: 'local-user',
      setMicrophoneEnabled: vi.fn(),
    },
    state: {
      isMicrophoneEnabled: true,
      agentState: 'listening',
      transcriptions: [] as unknown[],
    },
    ollamaSendMessage: vi.fn(),
  };
});

vi.mock('@livekit/components-react', () => ({
  SessionProvider: ({ children }: { children: unknown }) => children,
  RoomAudioRenderer: () => null,
  StartAudio: () => null,
  useSession: () => lk.session,
  useSessionContext: () => lk.session,
  useLocalParticipant: () => ({
    localParticipant: lk.localParticipant,
    isMicrophoneEnabled: lk.state.isMicrophoneEnabled,
    lastMicrophoneError: undefined,
  }),
  useVoiceAssistant: () => ({
    state: lk.state.agentState,
    agent: { identity: 'agent-1' },
  }),
  useTranscriptions: () => lk.state.transcriptions,
}));

vi.mock('livekit-client', () => ({
  Room: vi.fn().mockImplementation(function () {
    return lk.room;
  }),
  TokenSource: {
    custom: vi.fn((fn: unknown) => ({ fetch: fn })),
  },
  ConnectionState: {
    Disconnected: 'disconnected',
    Connecting: 'connecting',
    Connected: 'connected',
    Reconnecting: 'reconnecting',
    SignalReconnecting: 'signalReconnecting',
  },
}));

vi.mock('../../services/ollamaService', () => ({
  createAstrologyChat: vi.fn(() => ({ sendMessage: lk.ollamaSendMessage })),
  OllamaChat: class {},
}));

const context = {
  name: 'Ada',
  astrologySystem: 'Western',
} as HoroscopeData;

function agentTranscription(text: string, id = 'agent-stream'): TextStreamData {
  return {
    text,
    participantInfo: { identity: 'agent-1' },
    streamInfo: {
      id,
      topic: 'lk.transcription',
      timestamp: Date.now(),
      mimeType: 'text/plain',
      encryptionType: 0,
      attributes: { 'lk.segment_id': id },
    },
  } as unknown as TextStreamData;
}

function renderChatbot() {
  return render(<Chatbot context={context} isVedic={false} />);
}

function makeConnected() {
  lk.session.isConnected = true;
  lk.session.connectionState = 'connected';
  lk.room.state = 'connected';
}

function typeAndSend(message: string) {
  fireEvent.change(screen.getByPlaceholderText(/Ask about career/), {
    target: { value: message },
  });
  fireEvent.click(screen.getByLabelText('Send message'));
}

beforeEach(() => {
  vi.clearAllMocks();

  lk.session.isConnected = false;
  lk.session.connectionState = 'disconnected';
  lk.room.state = 'disconnected';
  lk.state.isMicrophoneEnabled = true;
  lk.state.agentState = 'listening';
  lk.state.transcriptions = [];

  lk.session.start.mockResolvedValue(undefined);
  lk.session.end.mockResolvedValue(undefined);
  lk.room.disconnect.mockResolvedValue(undefined);
  lk.room.localParticipant.sendText.mockResolvedValue({});
  lk.localParticipant.setMicrophoneEnabled.mockResolvedValue(undefined);
  lk.ollamaSendMessage.mockResolvedValue({ text: 'Ollama reply' });
});

describe('Chatbot text and voice routing', () => {
  it('uses the existing Ollama chat while voice is disconnected', async () => {
    renderChatbot();

    typeAndSend('Tell me about my Moon');

    expect(await screen.findByText('Ollama reply')).toBeInTheDocument();
    expect(lk.ollamaSendMessage).toHaveBeenCalledTimes(1);
    expect(lk.ollamaSendMessage).toHaveBeenCalledWith({
      message: 'Tell me about my Moon',
    });
    expect(lk.room.localParticipant.sendText).not.toHaveBeenCalled();
    expect(screen.getByText('Tell me about my Moon')).toBeInTheDocument();
  });

  it('starts a voice session with the microphone enabled', async () => {
    makeConnected();
    renderChatbot();

    fireEvent.click(screen.getByRole('button', { name: /start voice conversation/i }));

    await waitFor(() => {
      expect(lk.session.start).toHaveBeenCalledTimes(1);
    });
    expect(lk.session.start).toHaveBeenCalledWith({
      signal: expect.any(AbortSignal),
      tracks: { microphone: { enabled: true } },
    });
    expect(await screen.findByText(/Voice: Listening/)).toBeInTheDocument();
  });

  it('sends typed input to LiveKit lk.chat while connected and shows agent transcriptions in the same list', async () => {
    makeConnected();
    lk.state.transcriptions = [agentTranscription('The stars favor patience.')];
    renderChatbot();

    fireEvent.click(screen.getByRole('button', { name: /start voice conversation/i }));

    expect(await screen.findByText('The stars favor patience.')).toBeInTheDocument();

    typeAndSend('What about Venus?');

    await waitFor(() => {
      expect(lk.room.localParticipant.sendText).toHaveBeenCalledWith(
        'What about Venus?',
        { topic: 'lk.chat' }
      );
    });
    expect(lk.ollamaSendMessage).not.toHaveBeenCalled();
    expect(screen.getByText('What about Venus?')).toBeInTheDocument();
    expect(screen.getByText('The stars favor patience.')).toBeInTheDocument();
  });

  it('shows an actionable microphone error and a text-chat escape after a failed start', async () => {
    lk.session.connectionState = 'connecting';
    const permissionError = new Error('Permission denied by the browser');
    permissionError.name = 'NotAllowedError';
    lk.session.start.mockRejectedValue(permissionError);

    renderChatbot();
    fireEvent.click(screen.getByRole('button', { name: /start voice conversation/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Microphone access was blocked/i);
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /use text chat instead/i })
    ).toBeInTheDocument();
  });

  it('mutes only on request and ends the session without generating another token', async () => {
    makeConnected();
    renderChatbot();

    fireEvent.click(screen.getByRole('button', { name: /start voice conversation/i }));
    await screen.findByText(/Voice: Listening/);

    fireEvent.click(screen.getByRole('button', { name: /mute microphone/i }));

    await waitFor(() => {
      expect(lk.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(
        false,
        expect.any(Object)
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /end voice/i }));

    await waitFor(() => {
      expect(lk.room.disconnect).toHaveBeenCalledTimes(1);
    });
    expect(lk.session.end).not.toHaveBeenCalled();
    expect(
      await screen.findByRole('button', { name: /start voice conversation/i })
    ).toBeInTheDocument();
  });
});
