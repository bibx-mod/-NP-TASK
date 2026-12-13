import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Shield } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import { formatTimestamp } from '../../lib/utils';
import { markConversationRead, sendSupportMessage } from '../../services/firestoreService';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { SupportMessage } from '../../types/models';

export const MessagesPage: React.FC = () => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { showToast } = useToast();

  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profile?.uid) return;
    void markConversationRead(profile.uid, 'user');
    const q = query(
      collection(db, 'conversations', profile.uid, 'messages'),
      orderBy('createdAt', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportMessage, 'id'>) }))
        );
        setLoading(false);
        void markConversationRead(profile.uid, 'user');
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [profile?.uid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.uid || !text.trim() || sending) return;
    setSending(true);
    try {
      await sendSupportMessage({
        conversationUid: profile.uid,
        senderId: profile.uid,
        senderName: profile.displayName,
        senderEmail: profile.email,
        senderPhoto: profile.photoURL,
        senderRole: 'user',
        text,
      });
      setText('');
    } catch (err: any) {
      showToast(err?.message || 'Failed to send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-4 h-[calc(100dvh-11rem)] min-h-[440px]">
      <div className="flex items-center gap-3 shrink-0">
        <div className="w-11 h-11 rounded-2xl bg-[#003893] text-white flex items-center justify-center shrink-0">
          <MessageSquare className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            {t('navMessages')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {lang === 'ne'
              ? 'कुनै समस्या वा प्रश्न भए एडमिनलाई सिधै सन्देश पठाउनुहोस्।'
              : 'Send a direct message to Np Task support admin.'}
          </p>
        </div>
      </div>

      {/* Chat Thread */}
      <div className="flex-1 min-h-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-y-auto space-y-3">
        {loading ? (
          <CardSkeleton rows={3} />
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState
              title={lang === 'ne' ? 'अहिलेसम्म कुनै सन्देश छैन' : 'Start a conversation'}
              description={
                lang === 'ne'
                  ? 'तल सन्देश लेखेर एडमिनसँग कुरा सुरु गर्नुहोस्।'
                  : 'Write your question or support request below.'
              }
            />
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderRole === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    isMine
                      ? 'bg-[#003893] text-white rounded-br-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white rounded-bl-sm'
                  }`}
                >
                  {!isMine && (
                    <p className="text-[11px] font-bold text-[#DC143C] dark:text-rose-400 flex items-center gap-1 mb-0.5">
                      <Shield className="w-3 h-3" />
                      Admin Support
                    </p>
                  )}
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 px-1">
                  {formatTimestamp(msg.createdAt)}
                </span>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Message Composer */}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shrink-0"
      >
        <input
          type="text"
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={lang === 'ne' ? 'यहाँ सन्देश लेख्नुहोस्...' : 'Type your message to admin...'}
          className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none min-h-[44px]"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-4 py-2.5 text-xs sm:text-sm font-bold min-h-[44px] disabled:opacity-50 shrink-0 transition"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{lang === 'ne' ? 'पठाउनुहोस्' : 'Send'}</span>
        </button>
      </form>
    </div>
  );
};
