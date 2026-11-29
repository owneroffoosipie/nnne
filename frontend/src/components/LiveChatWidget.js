"use client";

import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import ChatPanel from "@/components/ChatPanel";
import { useParticipantChat } from "@/hooks/useChat";
import { consumeOpenSupportChat, OPEN_SUPPORT_CHAT_EVENT } from "@/lib/supportChatIntent";

export default function LiveChatWidget({ portal = "user" }) {
  const [open, setOpen] = useState(false);
  const {
    messages,
    thread,
    unread,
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
  } = useParticipantChat(portal);

  useEffect(() => {
    if (consumeOpenSupportChat()) {
      setOpen(true);
    }
    const onOpen = () => {
      consumeOpenSupportChat();
      setOpen(true);
    };
    window.addEventListener(OPEN_SUPPORT_CHAT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUPPORT_CHAT_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (open) loadMessages();
  }, [open, loadMessages]);

  const title = portal === "distributor" ? "Chat with Admin" : "Support Chat";
  const subtitle =
    portal === "distributor" ? "Message the admin team" : "Get help from our support team";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-20 right-4 z-[200] flex size-14 items-center justify-center rounded-full bg-primary text-white shadow-lg hover:opacity-90 lg:bottom-6"
        aria-label="Open chat"
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
        {!open && unread > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed right-4 bottom-36 z-[200] h-[min(70vh,520px)] w-[min(100vw-2rem,380px)] overflow-hidden rounded-xl shadow-2xl lg:bottom-24">
          <ChatPanel
            title={title}
            subtitle={subtitle}
            messages={messages}
            loading={loading}
            sending={sending}
            uploadingImage={uploadingImage}
            error={error}
            onSend={sendMessage}
            onUploadImage={uploadChatImage}
            onMarkRead={open ? markRead : undefined}
            viewerRole={portal === "distributor" ? "distributor" : "user"}
            chatBanned={banned || thread?.chatBanned}
            banReason={thread?.banReason}
            imageQuota={imageQuota || thread?.imageQuota}
            className="h-full"
          />
        </div>
      )}
    </>
  );
}
