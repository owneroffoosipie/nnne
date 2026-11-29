"use client";

import { useEffect, useRef } from "react";
import { Send, Loader2, ImagePlus, Ban } from "lucide-react";
import { BTN_PRIMARY, INPUT_CLASS } from "@/lib/tradeUi";

function fmtTime(s) {
  if (!s) return "";
  try {
    return new Date(s).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "";
  }
}

function MessageBubble({ message, isMine }) {
  const hasImage = message.attachmentType === "image" && message.attachmentUrl;
  const hasText = message.body?.trim();

  return (
    <div
      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
        isMine
          ? "rounded-br-md bg-gradient-to-b from-primary to-primary text-white"
          : "rounded-bl-md border border-zinc-100/80 bg-white text-zinc-900 ring-1 ring-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:ring-zinc-800"
      }`}
    >
      {hasImage && (
        <a href={message.attachmentUrl} target="_blank" rel="noopener noreferrer" className="mb-1.5 block">
          <img
            src={message.attachmentUrl}
            alt="Attachment"
            className="max-h-48 max-w-full rounded-xl object-cover"
          />
        </a>
      )}
      {hasText && <p className="whitespace-pre-wrap break-words">{message.body}</p>}
      {!hasText && hasImage && (
        <p className={`text-xs italic ${isMine ? "text-white/80" : "text-zinc-500"}`}>Image</p>
      )}
      <p className={`mt-1 text-[10px] ${isMine ? "text-white/70" : "text-zinc-400"}`}>
        {fmtTime(message.createdAt)}
      </p>
    </div>
  );
}

export default function ChatPanel({
  title = "Support",
  subtitle,
  messages = [],
  loading = false,
  sending = false,
  uploadingImage = false,
  error = "",
  onSend,
  onUploadImage,
  onMarkRead,
  viewerRole = "user",
  emptyText = "No messages yet. Say hello!",
  className = "",
  chatBanned = false,
  banReason = "",
  imageQuota = null,
  showImageUpload = true,
  messageSearch = "",
  headerExtra = null,
  flush = false,
}) {
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const fileRef = useRef(null);

  const filteredMessages = messageSearch.trim()
    ? messages.filter(
        (m) =>
          (m.body || "").toLowerCase().includes(messageSearch.toLowerCase()) ||
          (m.attachmentUrl || "").toLowerCase().includes(messageSearch.toLowerCase())
      )
    : messages;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [filteredMessages, loading]);

  useEffect(() => {
    onMarkRead?.();
  }, [messages.length, onMarkRead]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const text = inputRef.current?.value?.trim();
    if (!text || sending || chatBanned) return;
    onSend?.(text);
    if (inputRef.current) inputRef.current.value = "";
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) onUploadImage?.(file);
    e.target.value = "";
  };

  const busy = sending || uploadingImage;
  const canUpload = showImageUpload && onUploadImage && !chatBanned && (imageQuota?.remaining ?? 1) > 0;

  return (
    <div
      className={`flex h-full min-h-0 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background ${
        flush ? "" : "rounded-2xl border border-zinc-100/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ring-1 ring-zinc-100 dark:border-zinc-800 dark:ring-zinc-800"
      } ${className}`}
    >
      <div className="shrink-0 border-b border-zinc-200/60 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-zinc-800 dark:bg-card/95">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-zinc-50">{title}</h3>
            {subtitle && <div className="mt-0.5 truncate text-xs font-medium text-[#8E95A1]">{subtitle}</div>}
          </div>
          {headerExtra}
        </div>
        {imageQuota && showImageUpload && !chatBanned && (
          <p className="mt-1 text-[10px] font-medium text-zinc-400">
            Images today: {imageQuota.used}/{imageQuota.dailyLimit}
          </p>
        )}
      </div>

      {chatBanned && (
        <div className="flex shrink-0 items-start gap-2 border-b border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/30 dark:bg-amber-950/30 dark:text-amber-300">
          <Ban className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Chat access restricted</p>
            <p className="mt-0.5 text-xs">
              {banReason
                ? banReason
                : "You have been banned from chat. Contact support if you think this is a mistake."}
            </p>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : filteredMessages.length === 0 ? (
          <p className="py-10 text-center text-sm text-zinc-500">{messageSearch.trim() ? "No messages match your search" : emptyText}</p>
        ) : (
          filteredMessages.map((m) => {
            const isMine =
              m.senderRole === viewerRole || (viewerRole === "admin" && m.senderRole === "admin");
            return (
              <div key={m.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                <MessageBubble message={m} isMine={isMine} />
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="shrink-0 border-t border-red-100 bg-red-50 px-4 py-2 text-xs font-medium text-red-600 dark:border-red-900/30 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {!chatBanned && (
        <form
          onSubmit={handleSubmit}
          className="shrink-0 border-t border-zinc-200/60 bg-white/95 p-3 backdrop-blur-md dark:border-zinc-800 dark:bg-card/95"
        >
          <div className="flex items-center gap-2">
            {canUpload && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  title="Upload image"
                >
                  {uploadingImage ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                </button>
              </>
            )}
            <input
              ref={inputRef}
              type="text"
              placeholder="Type a message…"
              disabled={busy}
              className={`${INPUT_CLASS} flex-1 !py-2.5`}
            />
            <button
              type="submit"
              disabled={busy}
              className={`${BTN_PRIMARY} !size-11 !w-11 shrink-0 !rounded-xl !p-0`}
              aria-label="Send message"
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
