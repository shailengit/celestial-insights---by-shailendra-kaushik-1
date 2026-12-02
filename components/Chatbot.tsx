import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { createAstrologyChat, createCombinedAstrologyChat, OllamaChat } from '../services/ollamaService';
import { HoroscopeData, CompatibilityData, CombinedReading, ChatMessage } from '../types';
import { SendIcon } from './icons/SendIcon';
import { VoiceSession } from './voice/VoiceSession';
import {
  MAX_CHAT_ENTRIES,
  createChatEntry,
  mergeConversation,
  mergeVoiceRows,
  type ChatEntry,
  type VoiceTranscriptRow,
} from './voice/chatTranscript';
import { describeVoiceError } from './voice/voiceStatus';

interface ChatbotProps {
  context: HoroscopeData | CompatibilityData | CombinedReading;
  isVedic: boolean;
  /**
   * Mirrors the rendered conversation (typed turns plus voice transcriptions)
   * into the parent, so a saved report can include it. Pass a stable setter.
   */
  onMessagesChange?: (messages: ChatMessage[]) => void;
}

export const Chatbot: React.FC<ChatbotProps> = ({ context, isVedic, onMessagesChange }) => {
  const isCombined = 'western' in context;
  const isCompatibility = !isCombined && 'overallScore' in context;
  const name = isCombined
    ? context.western.name
    : isCompatibility
      ? (context as CompatibilityData).person1.name
      : (context as HoroscopeData).name;
  const greetingText = isCombined
    ? `Hello ${name}! I have both your Western and Vedic readings and the comparison. What would you like to know?`
    : `Hello ${name}! I'm here to discuss the ${isCompatibility ? 'compatibility match' : 'celestial chart'}. What would you like to know?`;

  // Base conversation: greeting, Ollama turns, and typed turns sent to LiveKit.
  // Speech and agent output transcriptions are merged in below without being
  // written into this state, so a partial update never creates a duplicate.
  const [entries, setEntries] = useState<ChatEntry[]>(() => [
    createChatEntry('ai', greetingText, 'system'),
  ]);
  const [voiceRows, setVoiceRows] = useState<VoiceTranscriptRow[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isVoiceSending, setIsVoiceSending] = useState(false);

  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceConnected, setVoiceConnected] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Use a ref to persist the Ollama chat session across renders without
  // triggering re-renders. It remains the offline fallback: it is only used
  // while the voice room is disconnected.
  const chatSessionRef = useRef<OllamaChat | null>(null);
  const voiceSenderRef = useRef<((text: string) => Promise<void>) | null>(null);

  // Initialise the Ollama session and reset every session-only piece of state
  // when the report changes.
  useEffect(() => {
    try {
      chatSessionRef.current = 'western' in context
        ? createCombinedAstrologyChat(context)
        : createAstrologyChat(context);
      setEntries([createChatEntry('ai', greetingText, 'system')]);
    } catch (error) {
      console.error('Failed to initialize chat:', error);
      setEntries([
        createChatEntry(
          'error',
          "I'm having trouble connecting to the stars right now. Please refresh the page.",
          'system'
        ),
      ]);
    }

    setVoiceRows([]);
    setVoiceActive(false);
    setVoiceConnected(false);
    setIsVoiceSending(false);
    voiceSenderRef.current = null;
  }, [context]);

  const appendEntry = useCallback(
    (author: ChatEntry['author'], text: string, origin: ChatEntry['origin']) => {
      setEntries((previous) => {
        const next = [...previous, createChatEntry(author, text, origin)];
        return next.slice(-MAX_CHAT_ENTRIES);
      });
    },
    []
  );

  const handleVoiceConnectedChange = useCallback((connected: boolean) => {
    setVoiceConnected(connected);
  }, []);

  const handleVoiceSenderChange = useCallback(
    (sender: ((text: string) => Promise<void>) | null) => {
      voiceSenderRef.current = sender;
    },
    []
  );

  const handleVoiceRows = useCallback((rows: VoiceTranscriptRow[]) => {
    setVoiceRows((previous) => mergeVoiceRows(previous, rows));
  }, []);

  const handleVoiceEnded = useCallback(() => {
    voiceSenderRef.current = null;
    setVoiceConnected(false);
    setVoiceActive(false);
    setIsVoiceSending(false);
  }, []);

  // One rendered conversation: base turns plus speech/agent transcriptions.
  const visibleMessages = useMemo(
    () => mergeConversation(entries, voiceRows),
    [entries, voiceRows]
  );

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Keyed on visibleMessages rather than base entries: a partial transcription
  // updates in place, so the row count can stay the same while its text grows.
  useEffect(scrollToBottom, [visibleMessages]);

  // Mirror exactly what is on screen upward for the saved report. Reading from
  // the merged list means spoken turns are included, not only typed ones.
  useEffect(() => {
    onMessagesChange?.(
      visibleMessages.map(({ author, text, timestamp }) => ({ author, text, timestamp }))
    );
  }, [visibleMessages, onMessagesChange]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const userMessage = inputValue.trim();
    if (!userMessage || isLoading || isVoiceSending) return;

    // While the LiveKit room is connected, typed and spoken turns share the
    // same agent. The local sender does not receive its own text stream back,
    // so the typed turn is appended locally. If a deployment does echo it back,
    // mergeConversation drops the duplicate transcription.
    if (voiceConnected) {
      const sender = voiceSenderRef.current;
      if (!sender) {
        appendEntry(
          'error',
          'The voice session is still getting ready for typed questions. Wait a moment, then send again.',
          'system'
        );
        return;
      }

      appendEntry('user', userMessage, 'live-typed');
      setInputValue('');
      setIsVoiceSending(true);

      try {
        await sender(userMessage);
      } catch (err) {
        appendEntry(
          'error',
          describeVoiceError(
            err,
            'The message could not be sent to the astrologer. Wait a moment and try again.'
          ),
          'system'
        );
      } finally {
        setIsVoiceSending(false);
      }
      return;
    }

    // Disconnected (or still connecting): keep the original Ollama text path.
    if (!chatSessionRef.current) {
      appendEntry(
        'error',
        'Chat session not initialized. Please try refreshing.',
        'system'
      );
      return;
    }

    appendEntry('user', userMessage, 'ollama');
    setInputValue('');
    setIsLoading(true);

    try {
      const response = await chatSessionRef.current.sendMessage({ message: userMessage });
      const aiResponse = response.text || 'I see something in your chart, but the words escape me.';
      appendEntry('ai', aiResponse, 'ollama');
    } catch (err) {
      console.error('Chat error:', err);
      appendEntry(
        'error',
        'The celestial connection was interrupted. Please try asking again.',
        'system'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const theme = {
    panelBg: 'glass-strong',
    panelBorder: isVedic ? 'border-amber-500/20' : 'border-indigo-500/20',
    headerGradient: isVedic ? 'from-amber-200 via-yellow-200 to-orange-200' : 'from-indigo-200 via-violet-200 to-fuchsia-200',
    inputBg: 'bg-white/[0.06]',
    inputBorder: isVedic ? 'border-amber-500/30' : 'border-indigo-500/30',
    focusRing: isVedic ? 'focus:ring-amber-500' : 'focus:ring-indigo-500',
    buttonColor: isVedic ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500' : 'bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500',
    userBubble: isVedic ? 'bg-gradient-to-br from-amber-600 to-orange-600 text-white' : 'bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white',
    aiBubble: isVedic ? 'bg-amber-500/10 text-amber-100 border border-amber-500/20' : 'bg-white/[0.06] text-slate-200 border border-white/10',
    errorBubble: 'bg-red-500/10 text-red-300 border border-red-500/30',
    voiceStart: isVedic
      ? 'border border-amber-500/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25 focus:ring-amber-500'
      : 'border border-indigo-500/40 bg-indigo-500/15 text-indigo-100 hover:bg-indigo-500/25 focus:ring-indigo-500',
  };

  return (
    <>
      <style>{`
        .chatbot-content p {
            margin-bottom: 0.5rem;
        }
        .chatbot-content p:last-child {
            margin-bottom: 0;
        }
        .chatbot-content strong, .chatbot-content b {
            font-weight: 600;
        }
        .chatbot-content ul, .chatbot-content ol {
            margin-left: 1.25rem;
            margin-top: 0.5rem;
            margin-bottom: 0.5rem;
            padding-left: 0.5rem;
        }
        .chatbot-content ul {
            list-style-type: disc;
        }
        .chatbot-content ol {
            list-style-type: decimal;
        }
        .chatbot-content li {
            margin-bottom: 0.25rem;
        }
      `}</style>
      <div className={`${theme.panelBg} ${theme.panelBorder} border rounded-lg shadow-2xl p-4 md:p-6`}>
        <h3 className={`text-xl font-bold text-center text-transparent bg-clip-text bg-gradient-to-r ${theme.headerGradient} mb-4`}>
          Consult the Cosmos
        </h3>

        {isCombined && (
          <p className="mb-4 text-xs leading-relaxed text-slate-400">
            Voice conversation is available in Single Analysis and Compatibility Match. In Compare
            Systems the astrologer answers by text from both readings and their comparison.
          </p>
        )}

        {!isCombined && (
          <div className="mb-4">
            {voiceActive ? (
              <VoiceSession
                context={context}
                isVedic={isVedic}
                onConnectedChange={handleVoiceConnectedChange}
                onSendTextReady={handleVoiceSenderChange}
                onVoiceRows={handleVoiceRows}
                onEnded={handleVoiceEnded}
              />
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => setVoiceActive(true)}
                  aria-describedby="voice-off-status"
                  className={`rounded-md px-4 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 ${theme.voiceStart}`}
                >
                  Start voice conversation
                </button>
                <p id="voice-off-status" role="status" className="text-xs leading-relaxed text-slate-400">
                  Voice is off. Typed messages use the text reading and work without a microphone.
                </p>
              </div>
            )}
          </div>
        )}

        <div
          role="log"
          aria-label="Conversation"
          className="h-64 overflow-y-auto pr-2 space-y-4 mb-4"
        >
          {visibleMessages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.author === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[80%] min-w-0 rounded-lg px-4 py-2 text-sm ${msg.author === 'user' ? theme.userBubble :
                  msg.author === 'ai' ? `${theme.aiBubble} chatbot-content` :
                    theme.errorBubble
                  }`}
              >
                {msg.author === 'ai' ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {msg.text}
                  </ReactMarkdown>
                ) : (
                  <p style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</p>
                )}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex justify-start">
              <div className={`max-w-[80%] rounded-lg px-4 py-2 ${theme.aiBubble}`}>
                <div className="flex items-center space-x-1">
                  <span className="text-sm">Thinking</span>
                  <div className="w-1.5 h-1.5 bg-current rounded-full animate-bounce"></div>
                  <div className="w-1.5 h-1.5 bg-current rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                  <div className="w-1.5 h-1.5 bg-current rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Ask about career, love, or future events..."
            className={`flex-grow min-w-0 ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 ${theme.focusRing} transition`}
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading || isVoiceSending || !inputValue.trim()}
            className={`p-2 rounded-md text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${theme.buttonColor}`}
            aria-label="Send message"
          >
            <SendIcon className="w-5 h-5" />
          </button>
        </form>
      </div>
    </>
  );
};
