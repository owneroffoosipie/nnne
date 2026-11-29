"use client";

import { motion } from "framer-motion";

export const easeOut = [0.22, 1, 0.36, 1];

export const fadeUp = {
  hidden: { opacity: 0, y: 48 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.65, ease: easeOut } },
};

export const fadeIn = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.5, ease: easeOut } },
};

export const fadeLeft = {
  hidden: { opacity: 0, x: -56 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.7, ease: easeOut } },
};

export const fadeRight = {
  hidden: { opacity: 0, x: 56 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.7, ease: easeOut } },
};

export const scaleUp = {
  hidden: { opacity: 0, scale: 0.92 },
  visible: { opacity: 1, scale: 1, transition: { duration: 0.55, ease: easeOut } },
};

export const stagger = {
  visible: { transition: { staggerChildren: 0.08, delayChildren: 0.06 } },
};

export function Reveal({
  children,
  className = "",
  variant = fadeUp,
  delay = 0,
  once = true,
  as = motion.div,
}) {
  const Comp = as;
  return (
    <Comp
      initial="hidden"
      whileInView="visible"
      viewport={{ once, margin: "-60px" }}
      variants={variant}
      transition={{ delay }}
      className={className}
    >
      {children}
    </Comp>
  );
}

export function Counter({ value, suffix = "" }) {
  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.6 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, ease: easeOut }}
    >
      {value}
      {suffix}
    </motion.span>
  );
}

export const floatY = {
  animate: {
    y: [0, -12, 0],
    transition: { duration: 5, repeat: Infinity, ease: "easeInOut" },
  },
};

export const floatSlow = {
  animate: {
    y: [0, -8, 0],
    rotate: [0, 1, 0, -1, 0],
    transition: { duration: 7, repeat: Infinity, ease: "easeInOut" },
  },
};
