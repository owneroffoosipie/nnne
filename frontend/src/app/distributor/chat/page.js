"use client";

import { useEffect } from "react";
import ChatPanel from "@/components/ChatPanel";
import { useParticipantChat } from "@/hooks/useChat";

export default function DistributorChatPage() {
  const {
    messages,
    thread,
    loading,
    sending,
    error,
    loadMessages,
    sendMessage,
    markRead,
  } = useParticipantChat("distributor");

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  return (
    <div className="max-w-2xl mx-auto h-[calc(100dvh-10rem)] min-h-[480px]">
      <div className="mb-4">
        <h1 className="text-xl font-bold text-zinc-900">Live Chat</h1>
        <p className="text-sm text-zinc-500 mt-1">Chat directly with the admin support team</p>
      </div>
      <ChatPanel
        title="Admin Support"
        subtitle={thread?.participantCode ? `Distributor · ${thread.participantCode}` : undefined}
        messages={messages}
        loading={loading}
        sending={sending}
        error={error}
        onSend={sendMessage}
        onMarkRead={markRead}
        viewerRole="distributor"
        className="h-[calc(100%-4rem)]"
      />
    </div>
  );
}
