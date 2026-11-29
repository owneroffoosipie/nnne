"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  MessageCircle,
  Search,
  RefreshCw,
  Users,
  Store,
  Loader2,
  EyeOff,
  Eye,
  Ban,
  ShieldCheck,
  ImageIcon,
  Info,
  Mail,
  Phone,
  User,
  X,
  Plus,
} from "lucide-react";
import ChatPanel from "@/components/ChatPanel";
import { chatFetch, useChatSocket, appendUniqueMessage } from "@/hooks/useChat";
import { safeJson } from "@/lib/safeJson";
import ClientIdBadge from "@/components/ClientIdBadge";
import { getClientApiBase } from "@/lib/apiBase";

const API_BASE = getClientApiBase();
const token = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

function fmtTime(s) {
  if (!s) return "";
  try {
    return new Date(s).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "";
  }
}

async function adminPatch(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token()}`,
    },
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const data = await safeJson(res, {});
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

export default function AdminChatPage() {
  const searchParams = useSearchParams();
  const [threads, setThreads] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedThread, setSelectedThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState("");
  const [totalUnread, setTotalUnread] = useState(0);
  const [typeFilter, setTypeFilter] = useState("all");
  const [visibilityFilter, setVisibilityFilter] = useState("visible");
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [messageSearch, setMessageSearch] = useState("");
  const [globalResults, setGlobalResults] = useState([]);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [imageLimitInput, setImageLimitInput] = useState("5");
  const [banReasonInput, setBanReasonInput] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [showRightSidebar, setShowRightSidebar] = useState(true);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [usersForChat, setUsersForChat] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [startingChat, setStartingChat] = useState(false);

  const selected = selectedThread || threads.find((t) => t.id === selectedId) || null;

  const loadThreads = useCallback(async () => {
    setLoadingThreads(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (searchTerm.trim()) params.set("search", searchTerm.trim());
      params.set("visibility", visibilityFilter);
      params.set("limit", "100");

      const res = await fetch(`${API_BASE}/api/admin/chat/threads?${params}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load threads");
      setThreads(data.threads || []);
    } catch (err) {
      setError(err.message || "Failed to load threads");
      setThreads([]);
    } finally {
      setLoadingThreads(false);
    }
  }, [typeFilter, searchTerm, visibilityFilter]);

  const loadGlobalSearch = useCallback(async (q) => {
    if (!q.trim()) {
      setGlobalResults([]);
      setShowGlobalSearch(false);
      return;
    }
    try {
      const params = new URLSearchParams({ q: q.trim(), limit: "50" });
      const res = await fetch(`${API_BASE}/api/admin/chat/search?${params}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Search failed");
      setGlobalResults(data.results || []);
      setShowGlobalSearch(true);
    } catch (err) {
      setError(err.message || "Search failed");
      setGlobalResults([]);
    }
  }, []);

  const loadUnread = useCallback(async () => {
    const { res, data } = await chatFetch("admin", "/api/admin/chat/unread");
    if (res.ok) setTotalUnread(data.unread ?? 0);
  }, []);

  const loadMessages = useCallback(async (threadId, search = "") => {
    if (!threadId) return;
    setLoadingMessages(true);
    setError("");
    try {
      const searchParam = search.trim() ? `&search=${encodeURIComponent(search.trim())}` : "";
      const res = await fetch(
        `${API_BASE}/api/admin/chat/threads/${threadId}/messages?limit=100${searchParam}`,
        { headers: { Authorization: `Bearer ${token()}` } }
      );
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load messages");
      setMessages(data.messages || []);
      if (data.thread) {
        setSelectedThread(data.thread);
        if (data.thread.imageQuota) {
          setImageLimitInput(String(data.thread.imageQuota.dailyLimit));
        }
      }
      await fetch(`${API_BASE}/api/admin/chat/threads/${threadId}/read`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token()}` },
      });
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t))
      );
      loadUnread();
    } catch (err) {
      setError(err.message || "Failed to load messages");
      setMessages([]);
    } finally {
      setLoadingMessages(false);
    }
  }, [loadUnread]);

  const sendMessage = async (body) => {
    if (!selectedId) return;
    const text = String(body || "").trim();
    if (!text) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/chat/threads/${selectedId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ body: text }),
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to send");
      if (data.message) {
        setMessages((prev) => appendUniqueMessage(prev, data.message));
      }
      if (data.thread) {
        setSelectedThread(data.thread);
        setThreads((prev) => {
          const others = prev.filter((t) => t.id !== data.thread.id);
          return [data.thread, ...others];
        });
      }
    } catch (err) {
      setError(err.message || "Failed to send");
    } finally {
      setSending(false);
    }
  };

  const uploadChatImage = async (file, caption = "") => {
    if (!selectedId || uploadingImage) return;
    setUploadingImage(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("image", file);
      if (caption) fd.append("caption", caption);

      const res = await fetch(`${API_BASE}/api/admin/chat/threads/${selectedId}/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token()}` },
        body: fd,
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Upload failed");

      if (data.message) {
        setMessages((prev) => appendUniqueMessage(prev, data.message));
      }
      if (data.thread) {
        setSelectedThread(data.thread);
        setThreads((prev) => {
          const others = prev.filter((t) => t.id !== data.thread.id);
          return [data.thread, ...others];
        });
      }
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to upload image");
    } finally {
      setUploadingImage(false);
    }
  };

  const runModeration = async (action, body) => {
    if (!selectedId) return;
    setActionLoading(action);
    setError("");
    try {
      const data = await adminPatch(`/api/admin/chat/threads/${selectedId}/${action}`, body);
      if (data.thread) {
        setSelectedThread(data.thread);
        setThreads((prev) => prev.map((t) => (t.id === data.thread.id ? { ...data.thread, unreadCount: t.unreadCount } : t)));
        if (data.thread.imageQuota) setImageLimitInput(String(data.thread.imageQuota.dailyLimit));
      }
      if (action === "hide" && visibilityFilter === "visible") {
        setSelectedId(null);
        setSelectedThread(null);
        setMessages([]);
      }
      await loadThreads();
    } catch (err) {
      setError(err.message || "Action failed");
    } finally {
      setActionLoading("");
    }
  };

  const saveImageLimit = async () => {
    if (!selectedId) return;
    setActionLoading("image-limit");
    setError("");
    try {
      const data = await adminPatch(`/api/admin/chat/threads/${selectedId}/image-limit`, {
        dailyLimit: Number(imageLimitInput),
      });
      if (data.thread) {
        setSelectedThread(data.thread);
        setThreads((prev) => prev.map((t) => (t.id === data.thread.id ? { ...data.thread, unreadCount: t.unreadCount } : t)));
      }
    } catch (err) {
      setError(err.message || "Failed to set image limit");
    } finally {
      setActionLoading("");
    }
  };

  const updateThreadInList = useCallback((thread, message) => {
    if (!thread) return;
    setThreads((prev) => {
      const others = prev.filter((t) => t.id !== thread.id);
      const existing = prev.find((t) => t.id === thread.id);
      const unreadCount =
        selectedId === thread.id
          ? 0
          : (existing?.unreadCount || 0) + (message?.senderRole !== "admin" ? 1 : 0);
      return [{
        ...thread,
        unreadCount,
        lastMessage: message?.body || (message?.attachmentUrl ? "[Image]" : thread.lastMessage),
        lastSenderRole: message?.senderRole ?? thread.lastSenderRole,
      }, ...others];
    });
    if (selectedId === thread.id) {
      setSelectedThread((prev) => ({ ...prev, ...thread }));
    }
  }, [selectedId]);

  const { joinThread, leaveThread } = useChatSocket("admin", {
    onMessage: ({ thread, message }) => {
      if (!message) return;
      if (thread) updateThreadInList(thread, message);
      if (thread?.id === selectedId || message.threadId === selectedId) {
        setMessages((prev) => appendUniqueMessage(prev, message));
      }
      loadUnread();
    },
    onThreadUpdate: ({ thread, message }) => {
      if (thread) updateThreadInList(thread, message);
      loadUnread();
    },
    onUnread: ({ total, unread }) => {
      if (total != null) setTotalUnread(total);
      else if (unread != null) setTotalUnread(unread);
    },
  });

  useEffect(() => {
    loadThreads();
    loadUnread();
  }, [loadThreads, loadUnread]);

  useEffect(() => {
    const threadParam = searchParams?.get("thread");
    if (!threadParam || loadingThreads) return;
    const id = Number(threadParam);
    if (!Number.isFinite(id) || id <= 0) return;
    if (selectedId === id) return;
    const found = threads.find((t) => t.id === id);
    if (found) selectThread(id);
    else setSelectedId(id);
  }, [searchParams, threads, loadingThreads, selectedId]);

  useEffect(() => {
    if (selectedId) {
      joinThread(selectedId);
      loadMessages(selectedId);
    }
    return () => {
      if (selectedId) leaveThread(selectedId);
    };
  }, [selectedId, joinThread, leaveThread, loadMessages]);

  const handleSearch = (e) => {
    e.preventDefault();
    setSearchTerm(searchInput);
    loadGlobalSearch(searchInput);
  };

  const selectThread = (threadId) => {
    setSelectedId(threadId);
    setShowGlobalSearch(false);
    setMessageSearch("");
  };

  const openThread = (thread) => {
    if (!thread?.id) return;
    setThreads((prev) => {
      const rest = prev.filter((t) => t.id !== thread.id);
      return [thread, ...rest];
    });
    setSelectedThread(thread);
    selectThread(thread.id);
    setNewChatOpen(false);
  };

  const loadUsersForChat = useCallback(async (q) => {
    setUsersLoading(true);
    try {
      const params = new URLSearchParams({ status: "approved", role: "user", limit: "30" });
      if (q?.trim()) params.set("search", q.trim());
      const res = await fetch(`${API_BASE}/api/admin/users?${params}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await safeJson(res, {});
      if (!res.ok) throw new Error(data.error || "Failed to load users");
      setUsersForChat(data.users || []);
    } catch (err) {
      setError(err.message || "Failed to load users");
      setUsersForChat([]);
    } finally {
      setUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!newChatOpen) return undefined;
    const t = setTimeout(() => loadUsersForChat(userSearch), 200);
    return () => clearTimeout(t);
  }, [newChatOpen, userSearch, loadUsersForChat]);

  const startChatWithUser = async (userId) => {
    if (!userId || startingChat) return;
    setStartingChat(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/admin/chat/threads`, {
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
      await loadThreads();
    } catch (err) {
      setError(err.message || "Failed to start chat");
    } finally {
      setStartingChat(false);
    }
  };

  const existingParticipantIds = useMemo(
    () => new Set(threads.map((t) => Number(t.participantId)).filter(Boolean)),
    [threads]
  );

  const initials = selected ? (selected.participantName || "U").split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2) : "U";

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)] min-h-0 bg-background text-zinc-800 dark:text-zinc-100">
      {/* Page Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-lg font-bold text-zinc-900 dark:text-foreground">Live Chat Portal</h1>
          <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">
            Manage user and distributor support threads
            {totalUnread > 0 && (
              <span className="ml-2 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                {totalUnread} unread
              </span>
            )}
          </p>
        </div>
        <button
          onClick={() => { loadThreads(); loadUnread(); }}
          disabled={loadingThreads}
          className="flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-border px-3.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <RefreshCw className={`size-3.5 ${loadingThreads ? "animate-spin" : ""}`} />
          Refresh list
        </button>
      </div>

      {error && !selectedId && (
        <div className="mb-3 shrink-0 rounded-xl border border-red-200 bg-red-50/50 px-4.5 py-3.5 text-xs text-red-700">{error}</div>
      )}

      {/* Main chat window split layout */}
      <div className="flex-1 flex min-h-0 bg-card border border-zinc-200 dark:border-border rounded-xl shadow-sm overflow-hidden">
        
        {/* THREADS COLUMN (LEFT) */}
        <div className="relative w-80 shrink-0 flex flex-col min-h-0 bg-white dark:bg-zinc-950/20 border-r border-zinc-200 dark:border-border">
          {/* Filters & search */}
          <div className="p-3 border-b border-zinc-200 dark:border-border space-y-2.5">
            <div className="flex gap-1 flex-wrap">
              {[
                { id: "all", label: "All" },
                { id: "user", label: "Users", icon: Users },
                { id: "distributor", label: "Distributors", icon: Store },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setTypeFilter(id)}
                  className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer transition-all ${
                    typeFilter === id ? "bg-primary text-white" : "bg-zinc-50 dark:bg-zinc-900 text-zinc-500 hover:bg-zinc-100"
                  }`}
                >
                  {Icon && <Icon className="size-3" />}
                  {label}
                </button>
              ))}
            </div>
            
            <div className="flex gap-1 border-t border-zinc-100 dark:border-border/40 pt-2">
              {[
                { id: "visible", label: "Visible" },
                { id: "hidden", label: "Hidden" },
                { id: "all", label: "All chats" },
              ].map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => setVisibilityFilter(id)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold cursor-pointer transition-all ${
                    visibilityFilter === id ? "bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900" : "bg-zinc-50 dark:bg-zinc-900 text-zinc-500 hover:bg-zinc-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            
            <form onSubmit={handleSearch} className="relative flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 size-3.5 text-zinc-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search users or messages…"
                  className="w-full rounded-xl border border-zinc-200 dark:border-border bg-zinc-50 dark:bg-zinc-900/50 text-xs pl-8.5 pr-3 py-2 outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary text-zinc-900 dark:text-foreground"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewChatOpen(true);
                  setUserSearch("");
                }}
                title="Start chat with a user"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white hover:opacity-90"
              >
                <Plus className="size-4" />
              </button>
            </form>
            <p className="text-[10px] text-zinc-400">Admins can message users first — they don&apos;t need to contact you.</p>
          </div>

          {showGlobalSearch && globalResults.length > 0 && (
            <div className="border-b border-zinc-200 dark:border-border max-h-40 overflow-y-auto bg-zinc-50/50 dark:bg-zinc-950/40">
              <p className="px-3 py-1.5 text-[9px] font-bold text-zinc-400 uppercase tracking-wider">Message matches</p>
              {globalResults.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => selectThread(r.threadId)}
                  className="w-full text-left px-3 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-900/40 text-xs border-t border-zinc-100 dark:border-border/40"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <p className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">{r.participantName || "Unknown"}</p>
                    <ClientIdBadge clientId={r.clientId} textClassName="font-mono text-[9px] font-semibold text-primary" />
                  </div>
                  <p className="text-zinc-500 truncate text-[11px] mt-0.5">{r.body || "[Image]"}</p>
                </button>
              ))}
            </div>
          )}

          {/* Threads list */}
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-border/40">
            {loadingThreads ? (
              <div className="flex justify-center py-12">
                <Loader2 className="size-5 animate-spin text-zinc-400" />
              </div>
            ) : threads.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-400">
                <MessageCircle className="size-8 mx-auto mb-2 text-zinc-300" />
                No conversations found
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
                const active = selectedId === t.id;
                const hasUnread = t.unreadCount > 0;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectThread(t.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors border-l-2 flex items-start gap-2.5 cursor-pointer ${
                      active
                        ? "bg-primary/5 border-l-primary"
                        : "hover:bg-zinc-50/50 dark:hover:bg-zinc-900/10 border-transparent"
                    }`}
                  >
                    <div className="size-8 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 flex items-center justify-center font-bold text-xs shrink-0">
                      {(t.participantName || "U").split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2)}
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-1.5">
                        <span className={`text-xs truncate ${hasUnread ? "font-bold text-zinc-900 dark:text-foreground" : "font-semibold text-zinc-700 dark:text-zinc-300"}`}>
                          {t.participantName || t.participantEmail || "Unknown"}
                        </span>
                        {hasUnread && (
                          <span className="shrink-0 flex size-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
                            {t.unreadCount}
                          </span>
                        )}
                      </div>
                      {t.participantEmail && (
                        <p className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate mt-0.5" title={t.participantEmail}>
                          {t.participantEmail}
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 mt-0.5">
                        <ClientIdBadge clientId={t.clientId} textClassName="font-mono text-[9px]" />
                        <span className="text-[10px] text-zinc-400 font-medium capitalize">
                          {t.participantType}
                          {t.participantCode ? ` · ${t.participantCode}` : ""}
                        </span>
                      </div>

                      {t.lastMessage && (
                        <p className={`text-[11px] truncate mt-1 ${hasUnread ? "font-semibold text-zinc-800 dark:text-zinc-200" : "text-zinc-400"}`}>
                          {t.lastMessage}
                        </p>
                      )}

                      {t.lastMessageAt && (
                        <p className="text-[9px] text-zinc-400 mt-1 font-mono">{fmtTime(t.lastMessageAt)}</p>
                      )}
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
                  <p className="text-[10px] text-zinc-500">Pick a user to message first</p>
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
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search users by name, email, client ID…"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-primary dark:border-border dark:bg-zinc-900/50"
                    autoFocus
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                {usersLoading || startingChat ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="size-5 animate-spin text-zinc-500" />
                  </div>
                ) : usersForChat.length === 0 ? (
                  <p className="px-4 py-10 text-center text-xs text-zinc-400">No users found</p>
                ) : (
                  usersForChat.map((u) => {
                    const already = existingParticipantIds.has(Number(u.id));
                    return (
                      <button
                        key={u.id}
                        type="button"
                        disabled={startingChat}
                        onClick={() => startChatWithUser(u.id)}
                        className="flex w-full items-start gap-2.5 border-b border-zinc-100 px-4 py-3 text-left hover:bg-zinc-50 dark:border-border/40 dark:hover:bg-zinc-900/20 disabled:opacity-50"
                      >
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800">
                          <User className="size-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-zinc-900 dark:text-foreground">{u.name || "—"}</p>
                          <p className="truncate text-[10px] text-zinc-500">{u.email || u.phone || "—"}</p>
                          {u.clientId && (
                            <ClientIdBadge clientId={u.clientId} textClassName="mt-0.5 font-mono text-[9px] text-primary" />
                          )}
                          {already && <p className="mt-0.5 text-[9px] text-zinc-400">Existing thread — opens conversation</p>}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* MIDDLE CHAT PANEL & COLLAPSIBLE SIDEBAR */}
        <div className="flex-1 min-w-0 min-h-0 flex bg-zinc-50 dark:bg-zinc-950/20">
          {selected ? (
            <div className="flex-1 flex min-w-0 min-h-0 divide-x divide-zinc-200 dark:divide-border overflow-hidden">
              {/* Chat messages thread */}
              <div className="flex-1 flex flex-col min-w-0 h-full">
                <ChatPanel
                  title={selected.participantName || "Client Support"}
                  subtitle={selected.clientId ? `Client ID: ${selected.clientId}` : "Support Chat"}
                  messages={messages}
                  loading={loadingMessages}
                  sending={sending}
                  error={error}
                  onSend={sendMessage}
                  onUploadImage={uploadChatImage}
                  uploadingImage={uploadingImage}
                  viewerRole="admin"
                  showImageUpload={true}
                  messageSearch={messageSearch}
                  className="flex-1 h-full w-full rounded-none border-none border-0 shadow-none bg-transparent"
                  flush={true}
                  headerExtra={
                    <button
                      onClick={() => setShowRightSidebar(!showRightSidebar)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        showRightSidebar
                          ? "bg-red-50 text-red-600 border-red-200 hover:bg-red-100 dark:bg-red-950/20 dark:text-red-400 dark:border-red-900/30"
                          : "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
                      }`}
                      title={showRightSidebar ? "Close Settings Section" : "Open Settings Section"}
                    >
                      <Info className="size-3.5" />
                      <span>{showRightSidebar ? "Close Settings" : "Manage Settings"}</span>
                    </button>
                  }
                />
              </div>

              {/* COLLAPSIBLE DETAILS SIDEBAR (RIGHT) */}
              {showRightSidebar && (
                <div className="w-80 border-l border-zinc-200 dark:border-border shrink-0 bg-white dark:bg-zinc-950/20 flex flex-col min-h-0 overflow-y-auto p-4.5 space-y-4 relative">
                  {/* Close button inside sidebar */}
                  <button
                    onClick={() => setShowRightSidebar(false)}
                    className="absolute right-3.5 top-3.5 p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                    title="Close settings"
                  >
                    <X className="size-4" />
                  </button>

                  {/* User Profile Card */}
                  <div className="flex flex-col items-center text-center pb-4.5 border-b border-zinc-100 dark:border-border/50 pt-2">
                    <div className="size-14 rounded-full bg-primary/15 text-primary font-bold text-lg flex items-center justify-center mb-2.5">
                      {initials}
                    </div>
                    <h3 className="font-bold text-sm text-zinc-900 dark:text-foreground line-clamp-1">{selected.participantName || "Client"}</h3>
                    <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mt-0.5">{selected.participantType}</p>
                    {selected.clientId && (
                      <div className="mt-2.5">
                        <ClientIdBadge clientId={selected.clientId} />
                      </div>
                    )}
                  </div>

                  {/* Contact details */}
                  <div className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-300">
                    <p className="font-semibold text-zinc-400 uppercase tracking-wider text-[9px]">Contact Details</p>
                    {selected.participantEmail && (
                      <div className="flex items-center gap-2">
                        <Mail className="size-3.5 text-zinc-400 shrink-0" />
                        <span className="truncate" title={selected.participantEmail}>{selected.participantEmail}</span>
                      </div>
                    )}
                    {selected.participantPhone && (
                      <div className="flex items-center gap-2">
                        <Phone className="size-3.5 text-zinc-400 shrink-0" />
                        <span>{selected.participantPhone}</span>
                      </div>
                    )}
                    {selected.participantCode && (
                      <div className="flex items-center gap-2">
                        <User className="size-3.5 text-zinc-400 shrink-0" />
                        <span>Referral Code: <span className="font-semibold font-mono">{selected.participantCode}</span></span>
                      </div>
                    )}
                  </div>

                  {/* Moderation Controls */}
                  <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-border/50">
                    <p className="font-semibold text-zinc-400 uppercase tracking-wider text-[9px]">Moderation controls</p>
                    
                    <div className="flex flex-col gap-2">
                      {selected.hiddenAt ? (
                        <button
                          type="button"
                          disabled={!!actionLoading}
                          onClick={() => runModeration("unhide")}
                          className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 dark:border-border px-3 py-2 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors disabled:opacity-60 cursor-pointer text-zinc-700 dark:text-zinc-300"
                        >
                          <Eye className="size-3.5" /> Show in main list
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!!actionLoading}
                          onClick={() => runModeration("hide")}
                          className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 dark:border-border px-3 py-2 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors disabled:opacity-60 cursor-pointer text-zinc-700 dark:text-zinc-300"
                        >
                          <EyeOff className="size-3.5" /> Hide conversation
                        </button>
                      )}

                      {selected.chatBanned ? (
                        <button
                          type="button"
                          disabled={!!actionLoading}
                          onClick={() => runModeration("unban")}
                          className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-green-200 dark:border-green-900 bg-green-50/50 dark:bg-green-950/20 px-3 py-2 text-xs font-semibold text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-950/30 transition-colors disabled:opacity-60 cursor-pointer"
                        >
                          <ShieldCheck className="size-3.5" /> Lift chat ban
                        </button>
                      ) : (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            disabled={!!actionLoading}
                            onClick={() => runModeration("ban", { reason: banReasonInput.trim() || undefined })}
                            className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/20 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-60 cursor-pointer"
                          >
                            <Ban className="size-3.5" /> Ban user from chat
                          </button>
                          <input
                            type="text"
                            value={banReasonInput}
                            onChange={(e) => setBanReasonInput(e.target.value)}
                            placeholder="Ban reason (optional)"
                            className="w-full rounded-xl border border-zinc-200 dark:border-border bg-transparent px-3 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary text-zinc-900 dark:text-foreground"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Daily image quota limits */}
                  <div className="space-y-2.5 pt-4 border-t border-zinc-100 dark:border-border/50">
                    <p className="font-semibold text-zinc-400 uppercase tracking-wider text-[9px]">Daily image uploads limit</p>
                    
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                        <ImageIcon className="size-3.5 shrink-0 text-zinc-400" />
                        <span>Used today: <span className="font-semibold text-zinc-800 dark:text-zinc-200">{selected.imageQuota?.used || 0} / {selected.imageQuota?.dailyLimit || 0}</span></span>
                      </div>
                      
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={imageLimitInput}
                          onChange={(e) => setImageLimitInput(e.target.value)}
                          className="w-16 rounded-xl border border-zinc-200 dark:border-border bg-transparent px-2.5 py-1 text-xs outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary text-zinc-950 dark:text-foreground font-mono"
                        />
                        <button
                          type="button"
                          disabled={actionLoading === "image-limit"}
                          onClick={saveImageLimit}
                          className="flex-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
                        >
                          {actionLoading === "image-limit" ? "Saving…" : "Set limit"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Search inside this thread */}
                  <div className="space-y-2 pt-4 border-t border-zinc-100 dark:border-border/50">
                    <p className="font-semibold text-zinc-400 uppercase tracking-wider text-[9px]">Search messages</p>
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 size-3.5 text-zinc-400" />
                      <input
                        type="text"
                        value={messageSearch}
                        onChange={(e) => setMessageSearch(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && selectedId && loadMessages(selectedId, messageSearch)}
                        placeholder="Type and press Enter…"
                        className="w-full rounded-xl border border-zinc-200 dark:border-border bg-transparent pl-8 pr-3 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary text-zinc-950 dark:text-foreground"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-zinc-400 dark:text-zinc-500">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-card border dark:border-border text-zinc-300 dark:text-zinc-800 mb-3 shadow-sm">
                <MessageCircle className="size-6" />
              </div>
              <p className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">Select a conversation</p>
              <p className="text-xs text-zinc-400 mt-1">Select a trader support chat from the left column to view messages.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
