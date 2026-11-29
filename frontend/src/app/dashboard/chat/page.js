"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import ChatPanel from "@/components/ChatPanel";
import { useParticipantChat } from "@/hooks/useChat";

export default function UserChatPage() {
  const {
    messages,
    thread,
    loading,
    sending,
    uploadingImage,
    banned,
    imageQuota,
    error,
    loadMessages,
    sendMessage,
    uploadChatImage,
    markRead,
  } = useParticipantChat("user");

  const [popupsDisabled, setPopupsDisabled] = useState(false);

  useEffect(() => {
    loadMessages();
    if (typeof window !== "undefined") {
      setPopupsDisabled(localStorage.getItem("popup_notifications_disabled") === "true");
    }
  }, [loadMessages]);

  const togglePopups = () => {
    const nextVal = !popupsDisabled;
    setPopupsDisabled(nextVal);
    localStorage.setItem("popup_notifications_disabled", String(nextVal));
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <ChatPanel
        title="Support Team Chat"
        subtitle={thread?.participantCode ? `User · ${thread.participantCode}` : "Direct Support"}
        messages={messages}
        loading={loading}
        sending={sending}
        uploadingImage={uploadingImage}
        error={error}
        onSend={sendMessage}
        onUploadImage={uploadChatImage}
        onMarkRead={markRead}
        viewerRole="user"
        chatBanned={banned || thread?.chatBanned}
        banReason={thread?.banReason}
        imageQuota={imageQuota || thread?.imageQuota}
        flush={true}
        className="flex-1 h-full w-full"
        headerExtra={
          <button
            onClick={togglePopups}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
              popupsDisabled
                ? "border-red-200 bg-red-50 text-red-600 dark:border-red-900/30 dark:bg-red-950/20 dark:text-red-400"
                : "border-primary/20 bg-primary/10 text-primary"
            }`}
          >
            <Bell className="size-3.5" />
            <span>{popupsDisabled ? "Pop-ups: Disabled" : "Pop-ups: Enabled"}</span>
          </button>
        }
      />
    </div>
  );
}
