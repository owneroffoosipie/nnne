"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Headphones, Loader2, MessageCircle, X } from "lucide-react";
import { getClientApiBase } from "@/lib/apiBase";
import { safeJson } from "@/lib/safeJson";
import { getStoredSession } from "@/lib/authSession";
import { markOpenSupportChat } from "@/lib/supportChatIntent";

export default function LandingHelpChat() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    if (!open || loaded) return;
    let cancelled = false;
    setLoading(true);
    fetch(`${getClientApiBase()}/api/landing-chat/quick-replies`)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (!cancelled) setItems(d.items || []);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, loaded]);

  const connectLiveAgent = () => {
    markOpenSupportChat();
    const session = getStoredSession();
    const role = session?.user?.role;
    if (role === "distributor") {
      router.push("/distributor");
      return;
    }
    if (role === "admin" || role === "super_admin") {
      router.push("/admin/chat");
      return;
    }
    if (session?.token) {
      router.push("/dashboard/watchlist");
      return;
    }
    router.push("/login");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-5 right-4 z-[180] flex size-14 items-center justify-center rounded-full bg-primary text-white shadow-[0_12px_40px_rgb(0,0,0,0.18)] transition hover:brightness-110 sm:bottom-6 sm:right-6"
        aria-label={open ? "Close help chat" : "Open help chat"}
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
      </button>

      {open && (
        <div className="fixed right-4 bottom-[5.25rem] z-[180] flex h-[min(70vh,540px)] w-[min(100vw-2rem,380px)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl sm:right-6 sm:bottom-24">
          <div className="flex items-start justify-between gap-3 bg-primary px-4 py-3.5 text-white">
            <div>
              <p className="text-sm font-semibold">Need help?</p>
              <p className="mt-0.5 text-xs text-white/80">Quick answers, or talk to a live agent</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="size-6 animate-spin text-primary" />
              </div>
            ) : items.length === 0 ? (
              <p className="px-2 py-10 text-center text-sm text-zinc-500">
                No quick answers yet. Connect with a live agent below.
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((item) => {
                  const isOpen = openId === item.id;
                  return (
                    <li key={item.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50/80">
                      <button
                        type="button"
                        onClick={() => setOpenId(isOpen ? null : item.id)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                      >
                        <span className="text-sm font-medium text-zinc-900">{item.question}</span>
                        <ChevronDown
                          className={`size-4 shrink-0 text-zinc-400 transition ${isOpen ? "rotate-180" : ""}`}
                        />
                      </button>
                      {isOpen && (
                        <p className="border-t border-zinc-200 px-3.5 py-3 text-sm leading-relaxed text-zinc-600">
                          {item.answer}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-zinc-200 bg-white p-3">
            <button
              type="button"
              onClick={connectLiveAgent}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800"
            >
              <Headphones className="size-4" />
              Talk to live agent
            </button>
            <p className="mt-2 text-center text-[11px] text-zinc-400">
              Login required.{" "}
              <Link href="/signup" className="font-medium text-primary hover:underline" onClick={() => markOpenSupportChat()}>
                Create account
              </Link>
            </p>
          </div>
        </div>
      )}
    </>
  );
}
