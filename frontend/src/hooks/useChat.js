"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSocket } from "@/lib/socket";
import { safeJson } from "@/lib/safeJson";

const API_BASE = "";

export function appendUniqueMessage(prev, message) {
  if (!message?.id) return prev;
  const id = Number(message.id);
  if (prev.some((m) => Number(m.id) === id)) return prev;
  return [...prev, message];
}

export function getChatToken(portal) {
  if (typeof window === "undefined") return null;
  if (portal === "admin") return localStorage.getItem("token");
  if (portal === "distributor") {
    return localStorage.getItem("token") || localStorage.getItem("distributor_token");
  }
  return localStorage.getItem("token");
}

export function useChatSocket(portal, { enabled = true, onMessage, onUnread, onThreadUpdate } = {}) {
  const onMessageRef = useRef(onMessage);
  const onUnreadRef = useRef(onUnread);
  const onThreadUpdateRef = useRef(onThreadUpdate);
  onMessageRef.current = onMessage;
  onUnreadRef.current = onUnread;
  onThreadUpdateRef.current = onThreadUpdate;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;

    const socket = getSocket();
    if (!socket) return undefined;

    const token = getChatToken(portal);
    if (!token) return undefined;

    const handleMessage = (payload) => onMessageRef.current?.(payload);
    const handleUnread = (payload) => onUnreadRef.current?.(payload);
    const handleThreadUpdate = (payload) => onThreadUpdateRef.current?.(payload);

    socket.on("chat:message", handleMessage);
    socket.on("chat:unread", handleUnread);
    socket.on("chat:thread_update", handleThreadUpdate);

    socket.emit("chat_register", { token, portal }, (res) => {
      if (res?.ok && res.unread != null) {
        onUnreadRef.current?.({ unread: res.unread, total: res.unread });
      }
    });

    return () => {
      socket.off("chat:message", handleMessage);
      socket.off("chat:unread", handleUnread);
      socket.off("chat:thread_update", handleThreadUpdate);
    };
  }, [portal, enabled]);

  const joinThread = useCallback((threadId) => {
    const socket = getSocket();
    if (!socket || !threadId) return;
    socket.emit("chat_join_thread", { threadId });
  }, []);

  const leaveThread = useCallback((threadId) => {
    const socket = getSocket();
    if (!socket || !threadId) return;
    socket.emit("chat_leave_thread", { threadId });
  }, []);

  return { joinThread, leaveThread };
}

export async function chatFetch(portal, path, options = {}) {
  const token = getChatToken(portal);
  const headers = {
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    "X-Chat-Portal": portal,
  };
  if (options.body && !headers["Content-Type"] && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await safeJson(res, {});
  return { res, data };
}

export function useParticipantChat(portal) {
  const [messages, setMessages] = useState([]);
  const [thread, setThread] = useState(null);
  const [unread, setUnread] = useState(0);
  const [imageQuota, setImageQuota] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [error, setError] = useState("");
  const [banned, setBanned] = useState(false);

  const loadThread = useCallback(async () => {
    const { res, data } = await chatFetch(portal, "/api/chat/thread");
    if (!res.ok) {
      if (res.status === 403 && /banned/i.test(data.error || "")) {
        setBanned(true);
        setError(data.error);
        return null;
      }
      throw new Error(data.error || "Failed to load chat");
    }
    setBanned(false);
    setThread(data.thread);
    setUnread(data.thread?.unreadCount ?? 0);
    if (data.thread?.imageQuota) setImageQuota(data.thread.imageQuota);
    return data.thread;
  }, [portal]);

  const loadMessages = useCallback(async () => {
    if (!getChatToken(portal)) {
      setError("Please log in to use chat");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const t = await loadThread();
      if (t?.chatBanned) {
        setMessages([]);
        setLoading(false);
        return;
      }
      const { res, data } = await chatFetch(portal, "/api/chat/messages?limit=100");
      if (!res.ok) {
        if (res.status === 403 && /banned/i.test(data.error || "")) {
          setBanned(true);
          setError(data.error);
          setMessages([]);
          return;
        }
        throw new Error(data.error || "Failed to load messages");
      }
      setMessages(data.messages || []);
    } catch (err) {
      setError(err.message || "Failed to load messages");
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, [portal, loadThread]);

  const markRead = useCallback(async () => {
    const { res, data } = await chatFetch(portal, "/api/chat/read", { method: "PATCH" });
    if (res.ok) setUnread(data.unread ?? 0);
  }, [portal]);

  const sendMessage = useCallback(
    async (body) => {
      const text = String(body || "").trim();
      if (!text || banned) return;
      setSending(true);
      setError("");
      try {
        const { res, data } = await chatFetch(portal, "/api/chat/messages", {
          method: "POST",
          body: JSON.stringify({ body: text }),
        });
        if (!res.ok) throw new Error(data.error || "Failed to send");
        if (data.message) {
          setMessages((prev) => appendUniqueMessage(prev, data.message));
        }
        if (data.thread) {
          setThread(data.thread);
          if (data.thread.imageQuota) setImageQuota(data.thread.imageQuota);
        }
      } catch (err) {
        setError(err.message || "Failed to send");
      } finally {
        setSending(false);
      }
    },
    [portal, banned]
  );

  const uploadChatImage = useCallback(
    async (file, caption = "") => {
      if (!file || banned) return;
      setUploadingImage(true);
      setError("");
      try {
        const form = new FormData();
        form.append("image", file);
        if (caption) form.append("caption", caption);

        const { res, data } = await chatFetch(portal, "/api/chat/upload", {
          method: "POST",
          body: form,
        });
        if (!res.ok) {
          if (data.quota) setImageQuota(data.quota);
          throw new Error(data.error || "Upload failed");
        }
        if (data.message) {
          setMessages((prev) => appendUniqueMessage(prev, data.message));
        }
        if (data.thread) setThread(data.thread);
        if (data.quota) setImageQuota(data.quota);
      } catch (err) {
        setError(err.message || "Upload failed");
      } finally {
        setUploadingImage(false);
      }
    },
    [portal, banned]
  );

  useChatSocket(portal, {
    enabled: true,
    onMessage: ({ message }) => {
      if (!message) return;
      setMessages((prev) => appendUniqueMessage(prev, message));
      if (message.senderRole === "admin") {
        setUnread((u) => u + 1);
      }
    },
    onUnread: ({ unread: n }) => {
      if (n != null) setUnread(n);
    },
  });

  return {
    messages,
    thread,
    unread,
    imageQuota,
    loading,
    sending,
    uploadingImage,
    banned,
    error,
    loadMessages,
    sendMessage,
    uploadChatImage,
    markRead,
    setUnread,
  };
}
