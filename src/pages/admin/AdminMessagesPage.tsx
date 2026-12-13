import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Shield, User as UserIcon } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import { formatTimestamp } from '../../lib/utils';
import { markConversationRead, sendSupportMessage } from '../../services/firestoreService';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { SupportConversation, SupportMessage } from '../../types/models';

export const AdminMessagesPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'conversations'), orderBy('updatedAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SupportConversation, 'id'>),
        }));
        setConversations(list);
        setLoadingList(false);
        if (!selectedUid && list.length > 0) {
          setSelectedUid(list[0].id);
        }
      },
      () => setLoadingList(false)
    );
    return () => unsub();
  }, [selectedUid]);

  useEffect(() => {
    if (!selectedUid) {
      setMessages([]);
      return;
    }
    void markConversationRead(selectedUid, 'admin');
    const q = query(
      collection(db, 'conversations', selectedUid, 'messages'),
      orderBy('createdAt', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportMessage, 'id'>) }))
        );
        void markConversationRead(selectedUid, 'admin');
      },
      () => setMessages([])
    );
    return () => unsub();
  }, [selectedUid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const activeConv = conversations.find((c) => c.id === selectedUid) || null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !selectedUid || !reply.trim() || sending) return;
    setSending(true);
    try {
      await sendSupportMessage({
        conversationUid: selectedUid,
        senderId: firebaseUser.uid,
        senderName: 'Admin Support',
        senderEmail: firebaseUser.email || undefined,
        senderRole: 'admin',
        text: reply,
      });
      setReply('');
    } catch (err: any) {
      showToast(err?.message || 'Failed to send reply.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          User Support Messages
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Reply directly to user questions and support chats in real time.
        </p>
      </div>

      {loadingList ? (
        <CardSkeleton rows={3} />
      ) : conversations.length === 0 ? (
        <EmptyState
          title="No messages yet"
          description="When a user sends a chat message from the app, their conversation will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 h-[calc(100dvh-13rem)] min-h-[460px]">
          {/* Inbox List */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {conversations.map((conv) => {
              const active = conv.id === selectedUid;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedUid(conv.id)}
                  className={`w-full text-left p-3.5 flex items-start gap-3 transition ${
                    active
                      ? 'bg-blue-50/80 dark:bg-blue-950/40 border-l-4 border-[#003893]'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden">
                    {conv.userPhoto ? (
                      <img
                        src={conv.userPhoto}
                        alt={conv.userName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserIcon className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {conv.userName}
                      </p>
                      {conv.unreadByAdmin > 0 && (
                        <span className="font-mono-num text-[10px] font-extrabold bg-[#DC143C] text-white px-1.5 py-0.5 rounded-full">
                          {conv.unreadByAdmin}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{conv.userEmail}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-1">
                      {conv.lastMessage}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Thread */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0 overflow-hidden">
            {activeConv ? (
              <>
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3 shrink-0">
                  <MessageSquare className="w-4 h-4 text-[#003893] dark:text-blue-400" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {activeConv.userName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{activeConv.userEmail}</p>
                  </div>
                </div>

                <div className="flex-1 min-h-0 p-4 overflow-y-auto space-y-3">
                  {messages.map((msg) => {
                    const isAdminMsg = msg.senderRole === 'admin';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            isAdminMsg
                              ? 'bg-[#003893] text-white rounded-br-sm'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white rounded-bl-sm'
                          }`}
                        >
                          {isAdminMsg && (
                            <p className="text-[10px] font-bold text-amber-300 flex items-center gap-1 mb-0.5">
                              <Shield className="w-3 h-3" />
                              You (Admin)
                            </p>
                          )}
                          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                        </div>
                        <span className="text-[10px] text-slate-400 mt-1 px-1">
                          {formatTimestamp(msg.createdAt)}
                        </span>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                <form
                  onSubmit={handleSend}
                  className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    maxLength={1000}
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder={`Reply to ${activeConv.userName}...`}
                    className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm min-h-[44px]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !reply.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-4 py-2.5 text-xs font-bold min-h-[44px] disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    Send
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center p-6 text-sm text-slate-500">
                Select a conversation on the left to reply.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
