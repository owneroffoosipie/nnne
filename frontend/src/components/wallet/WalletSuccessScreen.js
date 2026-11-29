"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { BTN_PRIMARY } from "@/lib/walletUi";
import { playWalletSuccessSound } from "@/lib/walletSuccessSound";

const PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  x: (i % 6) * 16 - 40 + (i % 3) * 8,
  delay: (i % 5) * 0.05,
  color: ["var(--primary)", "#22C55E", "#A855F7", "#F59E0B", "#EC4899"][i % 5],
}));

export default function WalletSuccessScreen({
  kind = "deposit",
  title,
  subtitle,
  detail,
  extra,
  onDone,
}) {
  const router = useRouter();

  useEffect(() => {
    playWalletSuccessSound(kind);
  }, [kind]);

  const handleDone = () => {
    window.dispatchEvent(new CustomEvent("wallet:refresh"));
    if (onDone) onDone();
    else router.push("/dashboard/wallet");
  };

  return (
    <div className="relative flex min-h-[60vh] flex-col items-center justify-center overflow-hidden px-4 py-10 text-center">
      {PARTICLES.map((p) => (
        <motion.span
          key={p.id}
          initial={{ opacity: 0, scale: 0, x: 0, y: 0 }}
          animate={{ opacity: [0, 1, 0], scale: [0, 1, 0.4], x: p.x, y: -80 - (p.id % 4) * 20 }}
          transition={{ duration: 0.9, delay: 0.15 + p.delay, ease: "easeOut" }}
          className="pointer-events-none absolute left-1/2 top-1/2 size-2 rounded-full"
          style={{ backgroundColor: p.color }}
        />
      ))}

      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="relative"
      >
        <motion.div
          initial={{ scale: 0.8, opacity: 0.6 }}
          animate={{ scale: 1.6, opacity: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="absolute inset-0 rounded-full bg-emerald-400/30"
        />
        <div className="relative flex size-24 items-center justify-center rounded-full bg-gradient-to-b from-emerald-400 to-emerald-600 shadow-[0_12px_40px_rgba(16,185,129,0.45)]">
          <CheckCircle2 className="size-12 text-white" strokeWidth={2.5} />
        </div>
      </motion.div>

      <motion.h2
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="mt-8 text-xl font-bold text-zinc-900 dark:text-zinc-50"
      >
        {title}
      </motion.h2>
      {subtitle ? (
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.28 }}
          className="mt-2 text-sm font-semibold text-emerald-600"
        >
          {subtitle}
        </motion.p>
      ) : null}
      {detail ? (
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.34 }}
          className="mt-2 max-w-xs text-xs leading-relaxed text-zinc-500"
        >
          {detail}
        </motion.p>
      ) : null}
      {extra ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="mt-4 w-full max-w-xs"
        >
          {extra}
        </motion.div>
      ) : null}

      <motion.button
        type="button"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.48 }}
        onClick={handleDone}
        className={`${BTN_PRIMARY} mt-8 max-w-xs`}
      >
        Back to wallet
      </motion.button>
    </div>
  );
}
