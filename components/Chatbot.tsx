import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { createAstrologyChat, OllamaChat } from '../services/ollamaService';
import { HoroscopeData, CompatibilityData } from '../types';
import { SendIcon } from './icons/SendIcon';

interface ChatbotProps {
  context: HoroscopeData | CompatibilityData;
  isVedic: boolean;
}

interface Message {
  author: 'user' | 'ai' | 'error';
  text: string;
}

export const Chatbot: React.FC<ChatbotProps> = ({ context, isVedic }) => {
  const isCompatibility = 'overallScore' in context;
  const name = isCompatibility ? (context as CompatibilityData).person1.name : (context as HoroscopeData).name;

  const [messages, setMessages] = useState<Message[]>([
    { author: 'ai', text: `Hello ${name}! I'm here to discuss the ${isCompatibility ? 'compatibility match' : 'celestial chart'}. What would you like to know?` }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Use a ref to persist the chat session across renders without triggering re-renders
  const chatSessionRef = useRef<OllamaChat | null>(null);

  // Initialize chat session when context changes
  useEffect(() => {
    try {
      chatSessionRef.current = createAstrologyChat(context);
      // Reset messages for new context
      setMessages([
        { author: 'ai', text: `Hello ${name}! I'm here to discuss the ${isCompatibility ? 'compatibility match' : 'celestial chart'}. What would you like to know?` }
      ]);
    } catch (error) {
      console.error("Failed to initialize chat:", error);
      setMessages([
        { author: 'error', text: "I'm having trouble connecting to the stars right now. Please refresh the page." }
      ]);
    }
  }, [context]);


  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(scrollToBottom, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const userMessage = inputValue.trim();
    if (!userMessage || isLoading) return;

    if (!chatSessionRef.current) {
      setMessages(prev => [...prev, { author: 'error', text: "Chat session not initialized. Please try refreshing." }]);
      return;
    }

    setMessages(prev => [...prev, { author: 'user', text: userMessage }]);
    setInputValue('');
    setIsLoading(true);

    try {
      const response = await chatSessionRef.current.sendMessage({ message: userMessage });
      const aiResponse = response.text || "I see something in your chart, but the words escape me.";
      setMessages(prev => [...prev, { author: 'ai', text: aiResponse }]);
    } catch (err) {
      console.error("Chat error:", err);
      const errorMessage = 'The celestial connection was interrupted. Please try asking again.';
      setMessages(prev => [...prev, { author: 'error', text: errorMessage }]);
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
        <div className="h-64 overflow-y-auto pr-2 space-y-4 mb-4">
          {messages.map((msg, index) => (
            <div key={index} className={`flex ${msg.author === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[80%] rounded-lg px-4 py-2 text-sm ${msg.author === 'user' ? theme.userBubble :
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
            className={`flex-grow ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 ${theme.focusRing} transition`}
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading || !inputValue}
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