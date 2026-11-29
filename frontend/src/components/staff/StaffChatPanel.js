"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search,
  Loader2,
  User,
  MessageCircle,
  Plus,
  X,
} from "lucide-react";
import ChatPanel from "@/components/ChatPanel";
import { useChatSocket, appendUniqueMessage } from "@/hooks/useChat";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";

const API_BASE = getClientApiBase();

export default function StaffChatPanel({ role }) {
  const searchParams = useSearchParams();
  const threadFromUrl = searchParams?.get("thread");
  const [threads, setThreads] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedThread, setSelectedThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [searchVal, setSearchVal] = useState("");

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [clients, setClients] = useState([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const [startingChat, setStartingChat] = useState(false);

  const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

  const selected = selectedThread || threads.find((t) => t.id === selectedId) || null;

  const loadThreads = useCallback(async () => {
    setLoadingThreads(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (searchTerm.trim()) params.set("search", searchTerm.trim());
      params.set("limit", "100");

      const res = await fetch(`${API_BASE}/api/staff/chat/threads?${params}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load threads");
      setThreads(data.threads || []);
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to load threads");
      setThreads([]);
    } finally {
      setLoadingThreads(false);
    }
  }, [searchTerm]);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearchTerm(searchVal);
  };

  const loadMessages = useCallback(async (threadId) => {
    setLoadingMessages(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/staff/chat/threads/${threadId}/messages?limit=100`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load messages");
      setMessages(data.messages || []);
      setSelectedThread(data.thread);

      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t))
      );
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to load messages");
      setMessages([]);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const handleSelectThread = useCallback((threadId) => {
    setSelectedId(threadId);
    setSelectedThread(null);
    setMessages([]);
    loadMessages(threadId);
  }, [loadMessages]);

  // Open thread from ?thread= when arriving from user detail Message button
  useEffect(() => {
    const id = Number(threadFromUrl);
    if (!id || Number.isNaN(id)) return;
    handleSelectThread(id);
  }, [threadFromUrl, handleSelectThread]);

  const openThread = (thread) => {
    if (!thread?.id) return;
    setThreads((prev) => {
      const exists = prev.find((t) => t.id === thread.id);
      if (exists) {
        return prev.map((t) => (t.id === thread.id ? { ...exists, ...thread } : t));
      }
      return [thread, ...prev];
    });
    setNewChatOpen(false);
    handleSelectThread(thread.id);
  };

  const loadClientsForNewChat = useCallback(async (search = "") => {
    setClientsLoading(true);
    try {
      const params = new URLSearchParams({ status: "approved" });
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`${API_BASE}/api/staff/users?${params}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load clients");
      setClients(data.users || []);
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to load clients");
      setClients([]);
    } finally {
      setClientsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!newChatOpen) return undefined;
    const t = setTimeout(() => loadClientsForNewChat(clientSearch), 200);
    return () => clearTimeout(t);
  }, [newChatOpen, clientSearch, loadClientsForNewChat]);

  const startChatWithUser = async (userId) => {
    if (!userId || startingChat) return;
    setStartingChat(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/staff/chat/threads`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ userId }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to start chat");
      openThread(data.thread);
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to start chat");
    } finally {
      setStartingChat(false);
    }
  };

  const existingParticipantIds = useMemo(
    () => new Set(threads.map((t) => Number(t.participantId)).filter(Boolean)),
    [threads]
  );

  const handleSend = async (bodyText) => {
    if (!selectedId || sending) return;
    setSending(true);
    try {
      const res = await fetch(`${API_BASE}/api/staff/chat/threads/${selectedId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ body: bodyText }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to send message");

      setMessages((prev) => appendUniqueMessage(prev, data.message));
      setThreads((prev) => {
        const item = prev.find((t) => t.id === selectedId);
        const rest = prev.filter((t) => t.id !== selectedId);
        if (item) {
          return [{ ...item, lastMessage: bodyText, lastMessageAt: new Date().toISOString() }, ...rest];
        }
        return prev;
      });
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to send");
    } finally {
      setSending(false);
    }
  };

  const handleUploadImage = async (file, caption = "") => {
    if (!selectedId || uploadingImage) return;
    setUploadingImage(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("image", file);
      if (caption) fd.append("caption", caption);

      const res = await fetch(`${API_BASE}/api/staff/chat/threads/${selectedId}/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token()}` },
        body: fd,
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setMessages((prev) => appendUniqueMessage(prev, data.message));
      setThreads((prev) => {
        const item = prev.find((t) => t.id === selectedId);
        const rest = prev.filter((t) => t.id !== selectedId);
        if (item) {
          return [{ ...item, lastMessage: caption || "[Image]", lastMessageAt: new Date().toISOString() }, ...rest];
        }
        return prev;
      });
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to upload image");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleMarkRead = useCallback(async () => {
    if (!selectedId) return;
    try {
      await fetch(`${API_BASE}/api/staff/chat/threads/${selectedId}/read`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token()}` },
      });
    } catch (err) {
      console.error(err);
    }
  }, [selectedId]);

  const { joinThread, leaveThread } = useChatSocket("admin", {
    onMessage: (payload) => {
      const incomingThread = payload.thread;
      const incomingMsg = payload.message;
      if (!incomingThread || !incomingMsg) return;

      if (incomingThread.id === selectedId) {
        setMessages((prev) => appendUniqueMessage(prev, incomingMsg));
        handleMarkRead();
      }

      setThreads((prev) => {
        const exists = prev.find((t) => t.id === incomingThread.id);
        const rest = prev.filter((t) => t.id !== incomingThread.id);

        if (exists) {
          const updated = {
            ...exists,
            lastMessage: incomingMsg.body || "[Image]",
            lastMessageAt: incomingMsg.createdAt,
            unreadCount:
              incomingThread.id === selectedId
                ? 0
                : incomingMsg.senderRole === "user"
                ? (exists.unreadCount || 0) + 1
                : exists.unreadCount,
          };
          return [updated, ...rest];
        }
        loadThreads();
        return prev;
      });
    },
    onThreadUpdate: (payload) => {
      const incomingThread = payload.thread;
      if (!incomingThread) return;
      setThreads((prev) => {
        const exists = prev.find((t) => t.id === incomingThread.id);
        if (!exists) {
          loadThreads();
          return prev;
        }
        return prev;
      });
    },
  });

  useEffect(() => {
    if (selectedId) {
      joinThread(selectedId);
      handleMarkRead();
      return () => leaveThread(selectedId);
    }
  }, [selectedId, joinThread, leaveThread, handleMarkRead]);

  return (
    <div className="flex h-full w-full min-h-0 bg-background divide-x divide-zinc-200 dark:divide-border overflow-hidden">
      <div className="w-80 shrink-0 flex flex-col min-h-0 bg-card relative">
        <div className="p-3 border-b border-zinc-200 dark:border-border space-y-2">
          <div className="flex items-center gap-2">
            <form onSubmit={handleSearchSubmit} className="relative flex-1">
              <input
                type="text"
                value={searchVal}
                onChange={(e) => setSearchVal(e.target.value)}
                placeholder="Search chats…"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-border bg-zinc-50 dark:bg-zinc-900/50 text-xs outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary text-zinc-900 dark:text-foreground"
              />
              <Search className="absolute left-3 top-2.5 text-zinc-400 size-3.5" />
            </form>
            <button
              type="button"
              onClick={() => {
                setNewChatOpen(true);
                setClientSearch("");
              }}
              title="Start chat with an assigned client"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white hover:opacity-90"
            >
              <Plus className="size-4" />
            </button>
          </div>
          <p className="text-[10px] text-zinc-400">
            You can message assigned clients first — they don’t need to contact you.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-border/40">
          {loadingThreads ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="size-5 animate-spin text-zinc-500" />
            </div>
          ) : threads.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-xs text-zinc-400">No chats yet</p>
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="size-3.5" /> Start a chat
              </button>
            </div>
          ) : (
            threads.map((t) => {
              const active = t.id === selectedId;
              const hasUnread = t.unreadCount > 0;
              return (
                <button
                  key={t.id}
                  onClick={() => handleSelectThread(t.id)}
                  className={`w-full text-left p-3.5 transition-colors flex items-start gap-2.5 border-l-2 cursor-pointer ${
                    active
                      ? "bg-primary/5 border-primary"
                      : "hover:bg-zinc-50/50 dark:hover:bg-zinc-900/20 border-transparent"
                  }`}
                >
                  <div className="size-8 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 flex items-center justify-center shrink-0">
                    <User className="size-4.5" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`text-xs truncate ${hasUnread ? "font-bold text-zinc-900 dark:text-foreground" : "font-semibold text-zinc-700 dark:text-zinc-300"}`}>
                        {t.participantName || "Trader"}
                      </span>
                      <span className="text-[10px] text-zinc-400 shrink-0">
                        {t.lastMessageAt ? new Date(t.lastMessageAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : ""}
                      </span>
                    </div>
                    {t.participantEmail && (
                      <p className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate mt-0.5" title={t.participantEmail}>
                        {t.participantEmail}
                      </p>
                    )}

                    <p className={`text-[11px] truncate mt-0.5 ${hasUnread ? "font-semibold text-zinc-800 dark:text-zinc-200" : "text-zinc-400"}`}>
                      {t.lastMessage || "No messages yet — say hello"}
                    </p>

                    <div className="flex items-center justify-between mt-1">
                      <span className="text-[9px] font-semibold text-zinc-400 font-mono">
                        {t.clientId ? `ID: ${t.clientId}` : ""}
                      </span>
                      {hasUnread && (
                        <span className="flex size-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
                          {t.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {newChatOpen && (
          <div className="absolute inset-0 z-20 flex flex-col bg-card">
            <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2.5 dark:border-border">
              <div>
                <p className="text-sm font-semibold text-zinc-900 dark:text-foreground">New chat</p>
                <p className="text-[10px] text-zinc-500">Pick an assigned client to message first</p>
              </div>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="border-b border-zinc-100 p-3 dark:border-border">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 size-3.5 text-zinc-400" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Search assigned clients…"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-primary dark:border-border dark:bg-zinc-900/50"
                  autoFocus
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {clientsLoading || startingChat ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="size-5 animate-spin text-zinc-500" />
                </div>
              ) : clients.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-zinc-400">
                  No assigned clients found
                </p>
              ) : (
                clients.map((u) => {
                  const already = existingParticipantIds.has(Number(u.id));
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={startingChat}
                      onClick={() => startChatWithUser(u.id)}
                      className="flex w-full items-start gap-2.5 border-b border-zinc-50 px-3.5 py-3 text-left hover:bg-zinc-50 dark:border-border/40 dark:hover:bg-zinc-900/30"
                    >
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <User className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-zinc-800 dark:text-foreground">
                          {u.name}
                        </p>
                        <p className="truncate text-[10px] text-zinc-400">
                          {[u.email, u.clientId].filter(Boolean).join(" · ")}
                        </p>
                        {already ? (
                          <p className="mt-0.5 text-[10px] font-medium text-primary">Open existing chat</p>
                        ) : (
                          <p className="mt-0.5 text-[10px] text-zinc-400">Start new conversation</p>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 flex flex-col min-h-0 bg-zinc-50 dark:bg-zinc-950/20 relative">
        {selected ? (
          <ChatPanel
            title={selected.participantName || "Client Chat"}
            subtitle={selected.clientId ? `Client ID: ${selected.clientId} · ${selected.participantEmail || ""}` : "Assigned Trader"}
            messages={messages}
            loading={loadingMessages}
            sending={sending}
            error={error}
            onSend={handleSend}
            onUploadImage={handleUploadImage}
            uploadingImage={uploadingImage}
            onMarkRead={handleMarkRead}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center text-center px-6">
            <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-400 dark:bg-zinc-800">
              <MessageCircle className="size-6" />
            </div>
            <p className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">No chat selected</p>
            <p className="mt-1 max-w-xs text-xs text-zinc-400">
              Select a chat on the left, or start a new one with an assigned client — you can message them first.
            </p>
            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white"
            >
              <Plus className="size-3.5" /> New chat
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
