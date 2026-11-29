"use client";

import { useEffect } from "react";
import { MessageCircle } from "lucide-react";
import ChatPanel from "@/components/ChatPanel";
import { useParticipantChat } from "@/hooks/useChat";

export default function SupportChatSection({ active = true }) {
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

  useEffect(() => {
    if (active) loadMessages();
  }, [active, loadMessages]);

  return (
    <div className="mb-4">
      <div className="flex items-center gap-2 mb-2 px-0.5">
        <MessageCircle className="size-4 text-primary" />
        <p className="text-sm font-semibold text-zinc-900 dark:text-foreground">Live chat</p>
      </div>
      <ChatPanel
        title="Support"
        subtitle="Chat with our team"
        messages={messages}
        loading={loading}
        sending={sending}
        uploadingImage={uploadingImage}
        error={error}
        onSend={sendMessage}
        onUploadImage={uploadChatImage}
        onMarkRead={active ? markRead : undefined}
        viewerRole="user"
        chatBanned={banned || thread?.chatBanned}
        banReason={thread?.banReason}
        imageQuota={imageQuota || thread?.imageQuota}
        className="h-[min(50vh,360px)]"
      />
    </div>
  );
}
