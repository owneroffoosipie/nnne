"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  motion,
  useScroll,
  useTransform,
  AnimatePresence,
} from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  Coins,
  Globe2,
  Play,
  Shield,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
  Users,
  Headphones,
  Share2,
  Layers,
  Activity,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketTicker } from "@/components/landing/market-ticker";
import LandingHeader from "@/components/landing/LandingHeader";
import FaqSection from "@/components/landing/FaqSection";
import { LANDING_IMAGES } from "@/components/landing/landingImages";
import { useAppSettings, useAppDisplayName } from "@/context/AppSettingsContext";
import { AppBrand } from "@/components/AppLogo";
import { APP_TAGLINE } from "@/lib/branding";
import {
  Reveal,
  stagger,
  fadeUp,
  fadeLeft,
  fadeRight,
  scaleUp,
  Counter,
  floatY,
  floatSlow,
} from "./animations";

const HERO_MARKETS = [
  "Algo Trading Bots",
  "Indian Stocks (F&O)",
  "MCX Commodities",
  "Crypto & Forex",
  "US Stocks",
  "Global Indices",
];

const TRUST_STRIP = [
  { icon: Check, label: "Algo Trading Bots", sub: "Automated strategies" },
  { icon: Clock, label: "24/7 Deposits", sub: "Fast wallet top-ups" },
  { icon: BarChart3, label: "Up to 500× Margin", sub: "Segment leverage" },
  { icon: Globe2, label: "Indian + US Markets", sub: "One platform" },
];

const MARKET_BANDS = [
  {
    tag: "NSE",
    title: "NSE Futures & Options",
    items: ["NSE Futures", "NSE Options", "Index F&O", "Stock F&O"],
    align: "left",
    gradient: "from-blue-500 to-blue-600",
    image: LANDING_IMAGES.nse,
  },
  {
    tag: "MCX",
    title: "Indian Commodity",
    items: ["Gold & Silver", "Crude & Gas", "Base Metals", "Agri contracts"],
    align: "right",
    gradient: "from-amber-500 to-orange-500",
    image: LANDING_IMAGES.mcx,
  },
  {
    tag: "Global",
    title: "Forex · Crypto · Indices",
    items: ["Major forex pairs", "Crypto perpetuals", "US30 · NAS100", "Live spread quotes"],
    align: "left",
    gradient: "from-violet-500 to-indigo-600",
    image: LANDING_IMAGES.global,
  },
  {
    tag: "US",
    title: "US Stocks",
    items: ["NASDAQ leaders", "Intraday & delivery", "Real-time LTP", "Unified margin"],
    align: "right",
    gradient: "from-sky-500 to-cyan-600",
    image: LANDING_IMAGES.us,
  },
];

const PARTNER_BENEFITS = [
  { icon: Users, title: "Refer & Earn", desc: "Multi-level referral commissions on every active trader you bring." },
  { icon: Wallet, title: "Fast Payouts", desc: "Track earnings in real time and withdraw referral wallet balance." },
  { icon: Share2, title: "Shareable Links", desc: "Unique referral codes for signup — grow your network effortlessly." },
  { icon: Headphones, title: "Partner Support", desc: "Dedicated support channels for partners and high-volume traders." },
  { icon: Layers, title: "Unified Platform", desc: "One login for stocks, F&O, MCX, crypto, forex, and US equities." },
  { icon: Shield, title: "Secure & Audited", desc: "Full transaction log, margin tracking, and admin oversight." },
];

const HOW_STEPS = [
  { step: 1, icon: Activity, title: "Create account", desc: "Sign up in minutes. Complete KYC and fund your wallet." },
  { step: 2, icon: Target, title: "Pick your market", desc: "Algo bots, stocks, options, MCX, crypto, forex, or US stocks." },
  { step: 3, icon: Zap, title: "Trade or deploy", desc: "Place orders yourself — or let an algo bot run the strategy." },
];

function TypewriterHeadline() {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % HERO_MARKETS.length), 2800);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="relative inline-block min-h-[1.15em] bg-gradient-to-r from-orange-500 to-amber-500 bg-clip-text text-transparent">
      <AnimatePresence mode="wait">
        <motion.span
          key={idx}
          initial={{ opacity: 0, y: 24, filter: "blur(8px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -20, filter: "blur(8px)" }}
          transition={{ duration: 0.45 }}
          className="inline-block"
        >
          {HERO_MARKETS[idx]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function MarketBand({ band, index }) {
  const isLeft = band.align === "left";
  return (
    <Reveal variant={isLeft ? fadeLeft : fadeRight} delay={index * 0.06}>
      <div
        className={`relative flex flex-col gap-5 md:flex-row md:items-stretch ${
          isLeft ? "md:flex-row" : "md:flex-row-reverse"
        }`}
      >
        <motion.div
          {...floatSlow}
          className={`relative mx-auto h-44 w-full max-w-[220px] shrink-0 overflow-hidden rounded-2xl shadow-xl ring-4 ring-white md:mx-0 md:h-auto md:w-48 ${
            isLeft ? "md:-mr-6 md:z-10" : "md:-ml-6 md:z-10"
          }`}
        >
          <Image src={band.image} alt={band.title} fill className="object-cover" sizes="220px" />
        </motion.div>
        <motion.div
          whileHover={{ scale: 1.015, y: -2 }}
          transition={{ type: "spring", stiffness: 320, damping: 24 }}
          className={`relative flex flex-1 flex-col justify-center overflow-hidden rounded-2xl bg-gradient-to-br ${band.gradient} p-6 text-white shadow-xl md:p-8`}
        >
          <div className="absolute -right-8 -top-8 size-32 rounded-full bg-white/10 blur-2xl" />
          <span className="mb-2 inline-flex w-fit rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wider">
            {band.tag}
          </span>
          <h3 className="font-display text-xl font-bold md:text-2xl">{band.title}</h3>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {band.items.map((item) => (
              <li key={item} className="flex items-center gap-2 text-sm font-medium text-white/95">
                <Check className="size-4 shrink-0" strokeWidth={3} />
                {item}
              </li>
            ))}
          </ul>
        </motion.div>
      </div>
    </Reveal>
  );
}

function FloatingCard({ children, className = "", delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.6 }}
      {...floatY}
      className={`rounded-2xl border border-zinc-200/80 bg-white/95 p-4 shadow-xl backdrop-blur-sm ${className}`}
    >
      {children}
    </motion.div>
  );
}

export default function LandingPage() {
  const router = useRouter();
  const heroRef = useRef(null);
  const settings = useAppSettings();
  const appName = useAppDisplayName();

  const { scrollYProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const heroImgY = useTransform(scrollYProgress, [0, 1], [0, 80]);
  const heroTextY = useTransform(scrollYProgress, [0, 1], [0, 40]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const token = localStorage.getItem("token");
    if (token) router.replace("/dashboard/watchlist");
  }, [router]);

  const futuresLev = settings.leverage_futures_intraday || "500";
  const forexLev = settings.leverage_forex_intraday || "200";

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <LandingHeader />

      <div className="pt-[4.25rem]">
        <MarketTicker />

        {/* Hero — light split layout */}
        <section
          ref={heroRef}
          className="landing-light-hero relative overflow-hidden border-b border-zinc-100"
        >
          <div className="landing-blob landing-blob-a" />
          <div className="landing-blob landing-blob-b" />

          <div className="container relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 md:py-20 lg:grid-cols-2 lg:gap-16 lg:py-24">
            <motion.div style={{ y: heroTextY }} initial="hidden" animate="visible" variants={stagger}>
              <motion.div
                variants={fadeUp}
                className="mb-5 inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-orange-600"
              >
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-orange-400 opacity-60" />
                  <span className="relative inline-flex size-2 rounded-full bg-orange-500" />
                </span>
                Zero Brokerage · {futuresLev}× Margin
              </motion.div>

              <motion.h1
                variants={fadeUp}
                className="font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-zinc-900 md:text-5xl lg:text-[3.25rem]"
              >
                Zero Brokerage in{" "}
                <br className="hidden sm:block" />
                <TypewriterHeadline />
              </motion.h1>

              <motion.p variants={fadeUp} className="mt-4 text-lg font-medium text-zinc-600">
                Trade Smart With {appName}
              </motion.p>
              <motion.p variants={fadeUp} className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-500">
                {APP_TAGLINE}. Algo bots · NSE · MCX · Crypto · Forex · US Stocks — one dashboard, live ticks, and automated execution.
              </motion.p>

              <motion.ul variants={stagger} className="mt-6 space-y-2">
                {[
                  `NSE & MCX Futures — up to ${futuresLev}× margin`,
                  `Forex & COMEX — up to ${forexLev}× margin`,
                  "Algo bots with systematic automated yield",
                ].map((line) => (
                  <motion.li key={line} variants={fadeUp} className="flex items-center gap-2 text-sm font-medium text-zinc-700">
                    <span className="flex size-5 items-center justify-center rounded-full bg-orange-100 text-orange-600">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                    {line}
                  </motion.li>
                ))}
              </motion.ul>

              <motion.div variants={fadeUp} className="mt-8 flex flex-wrap gap-3">
                <Button size="lg" className="gap-2 bg-orange-500 px-8 shadow-lg shadow-orange-500/25 hover:bg-orange-600" asChild>
                  <Link href="/signup">
                    Sign Up Free
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" className="border-zinc-300" asChild>
                  <a href="#markets">Explore Markets</a>
                </Button>
              </motion.div>
            </motion.div>

            <motion.div style={{ y: heroImgY }} className="relative mx-auto w-full max-w-lg lg:max-w-none">
              <motion.div
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.7, delay: 0.15 }}
                className="relative aspect-[4/5] overflow-hidden rounded-[2rem] border border-zinc-200/80 bg-zinc-100 shadow-2xl shadow-zinc-300/40 ring-1 ring-zinc-100 sm:aspect-[5/6]"
              >
                <Image
                  src={LANDING_IMAGES.heroPerson}
                  alt="Professional trader"
                  fill
                  priority
                  className="object-cover object-top"
                  sizes="(max-width: 1024px) 100vw, 520px"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-white/30 via-transparent to-transparent" />
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.95 }}
                  className="absolute left-1/2 top-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-orange-500 text-white shadow-xl shadow-orange-500/40"
                >
                  <Play className="size-7 translate-x-0.5 fill-white" />
                </motion.button>
              </motion.div>

              <FloatingCard className="absolute -left-2 top-8 z-10 max-w-[160px] sm:-left-6" delay={0.4}>
                <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-400">NIFTY 50</p>
                <p className="font-display text-lg font-bold text-emerald-600">+0.62%</p>
                <p className="text-xs text-zinc-500">24,182.45</p>
              </FloatingCard>

              <FloatingCard className="absolute -right-2 bottom-16 z-10 max-w-[170px] sm:-right-6" delay={0.55}>
                <div className="flex items-center gap-2">
                  <TrendingUp className="size-4 text-orange-500" />
                  <p className="text-xs font-bold text-zinc-800">Live Portfolio</p>
                </div>
                <p className="mt-1 font-display text-xl font-bold text-zinc-900">
                  <Counter value={`${futuresLev}×`} />
                </p>
                <p className="text-[10px] text-zinc-500">Max leverage</p>
              </FloatingCard>

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.65 }}
                className="absolute -bottom-4 left-4 right-4 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-3 shadow-xl sm:left-8 sm:right-8"
              >
                <div className="relative h-16 w-full overflow-hidden rounded-xl">
                  <Image src={LANDING_IMAGES.hero} alt="Market chart" fill className="object-cover" sizes="400px" />
                </div>
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* Trust strip */}
        <section className="border-b border-zinc-100 bg-zinc-50/80 py-10">
          <div className="container mx-auto max-w-6xl px-4">
            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={stagger}
              className="grid grid-cols-2 gap-6 md:grid-cols-4"
            >
              {TRUST_STRIP.map((item, i) => (
                <motion.div
                  key={item.label}
                  variants={fadeUp}
                  whileHover={{ y: -4 }}
                  className="flex flex-col items-center rounded-2xl bg-white p-5 text-center shadow-sm ring-1 ring-zinc-100"
                >
                  <motion.div
                    initial={{ scale: 0 }}
                    whileInView={{ scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.08, type: "spring" }}
                    className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-500 text-white shadow-md shadow-orange-500/30"
                  >
                    <item.icon className="size-5" />
                  </motion.div>
                  <p className="font-display text-sm font-bold text-zinc-900">{item.label}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">{item.sub}</p>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* Markets */}
        <section id="markets" className="py-24 md:py-32">
          <div className="container mx-auto max-w-5xl px-4">
            <Reveal className="mb-16 text-center">
              <p className="mb-2 text-sm font-bold uppercase tracking-widest text-orange-500">All exchanges</p>
              <h2 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl lg:text-5xl">
                Trade All Markets in One Platform
              </h2>
            </Reveal>
            <div className="space-y-12 md:space-y-16">
              {MARKET_BANDS.map((band, i) => (
                <MarketBand key={band.tag} band={band} index={i} />
              ))}
            </div>
          </div>
        </section>

        {/* Partner — light with image */}
        <section id="partner" className="relative overflow-hidden py-24 md:py-32">
          <div className="absolute inset-0">
            <Image src={LANDING_IMAGES.partner} alt="" fill className="object-cover" sizes="100vw" />
            <div className="absolute inset-0 bg-gradient-to-br from-blue-600/95 via-blue-500/92 to-indigo-700/95" />
          </div>
          <div className="landing-grid absolute inset-0 opacity-[0.07]" />

          <div className="container relative mx-auto max-w-6xl px-4">
            <Reveal className="mx-auto max-w-3xl text-center text-white">
              <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-blue-100">Partner Program</p>
              <h2 className="font-display text-3xl font-extrabold md:text-4xl lg:text-5xl">
                Your Gateway to Passive Trading Commissions
              </h2>
              <p className="mt-4 text-lg text-blue-50">
                Grow your network. <span className="font-bold text-amber-300">Earn more.</span> Always.
              </p>
            </Reveal>

            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: "-40px" }}
              variants={stagger}
              className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              {PARTNER_BENEFITS.map((b, i) => (
                <motion.div
                  key={b.title}
                  variants={scaleUp}
                  whileHover={{ y: -6, scale: 1.02 }}
                  transition={{ type: "spring", stiffness: 300 }}
                  className="rounded-2xl border border-white/20 bg-white/10 p-5 text-white backdrop-blur-md"
                >
                  <div className="mb-3 flex size-10 items-center justify-center rounded-xl bg-orange-500 shadow-lg">
                    <b.icon className="size-5" />
                  </div>
                  <h3 className="font-display font-bold">{b.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-blue-50/90">{b.desc}</p>
                </motion.div>
              ))}
            </motion.div>

            <Reveal className="mt-12 text-center">
              <Button size="lg" className="bg-white px-8 text-blue-700 shadow-xl hover:bg-blue-50" asChild>
                <Link href="/signup">
                  Start Your Partner Journey
                  <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
            </Reveal>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="bg-zinc-50 py-24 md:py-32">
          <div className="container mx-auto max-w-6xl px-4">
            <div className="grid items-center gap-14 lg:grid-cols-2">
              <Reveal variant={fadeLeft}>
                <h2 className="font-display text-3xl font-extrabold md:text-4xl">How it works</h2>
                <p className="mt-3 text-zinc-500">Three steps from signup to your first trade.</p>
                <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger} className="mt-10 space-y-6">
                  {HOW_STEPS.map((s) => (
                    <motion.div key={s.step} variants={fadeUp} className="flex gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-zinc-100">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
                        <s.icon className="size-6" />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-orange-500">Step {s.step}</p>
                        <h3 className="font-display font-bold text-zinc-900">{s.title}</h3>
                        <p className="mt-1 text-sm text-zinc-500">{s.desc}</p>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>
              </Reveal>
              <Reveal variant={fadeRight}>
                <motion.div {...floatY} className="relative aspect-[4/3] overflow-hidden rounded-3xl shadow-2xl ring-1 ring-zinc-200">
                  <Image src={LANDING_IMAGES.how} alt="Analytics dashboard" fill className="object-cover" sizes="(max-width:1024px) 100vw, 560px" />
                </motion.div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Platform */}
        <section className="border-y border-zinc-100 py-24 md:py-32">
          <div className="container mx-auto max-w-6xl px-4">
            <div className="grid items-center gap-16 lg:grid-cols-2">
              <Reveal variant={fadeLeft}>
                <p className="mb-2 text-sm font-bold uppercase tracking-widest text-orange-500">Platform</p>
                <h2 className="font-display mb-6 text-3xl font-extrabold md:text-4xl">
                  Built for speed, margin, and control
                </h2>
                <ul className="space-y-3">
                  {[
                    "Real-time LTP for thousands of instruments",
                    "Portfolio monitor with SL / Target alerts",
                    "Smart limit & bracket orders",
                    "Unified wallet with margin available / used",
                    "NSE, MCX, crypto, forex, indices, US stocks",
                    "Full audit log & contract notes",
                  ].map((text, i) => (
                    <motion.li
                      key={text}
                      initial={{ opacity: 0, x: -16 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: i * 0.05 }}
                      className="flex items-start gap-3 rounded-xl border border-zinc-100 bg-zinc-50 px-4 py-3"
                    >
                      <Sparkles className="mt-0.5 size-5 shrink-0 text-orange-500" />
                      <span className="text-sm font-medium">{text}</span>
                    </motion.li>
                  ))}
                </ul>
              </Reveal>
              <Reveal variant={fadeRight}>
                <motion.div
                  whileHover={{ scale: 1.02 }}
                  className="relative overflow-hidden rounded-3xl border border-zinc-200 shadow-2xl"
                >
                  <div className="relative aspect-[4/3]">
                    <Image src={LANDING_IMAGES.platform} alt="Trading platform" fill className="object-cover" sizes="560px" />
                  </div>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-zinc-900/90 to-transparent p-6 pt-16">
                    <div className="flex items-center gap-2 text-white">
                      <TrendingUp className="size-5 text-orange-400" />
                      <span className="font-display font-bold">Live Portfolio Monitor</span>
                      <span className="ml-auto rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">LIVE</span>
                    </div>
                    {[
                      { n: "NIFTY 24500 CE", p: "+₹12,450", up: true },
                      { n: "RELIANCE", p: "+₹3,820", up: true },
                      { n: "GOLD APR", p: "-₹1,240", up: false },
                    ].map((row) => (
                      <div key={row.n} className="mt-2 flex justify-between text-sm">
                        <span className="text-white/80">{row.n}</span>
                        <span className={`font-mono font-bold ${row.up ? "text-emerald-400" : "text-red-400"}`}>{row.p}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              </Reveal>
            </div>
          </div>
        </section>

        <FaqSection />

        {/* CTA */}
        <section className="py-24 md:py-32">
          <div className="container mx-auto max-w-4xl px-4">
            <Reveal variant={scaleUp}>
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-orange-500 via-orange-500 to-amber-500 px-8 py-20 text-center text-white shadow-2xl shadow-orange-500/25 md:px-16">
                <div className="absolute inset-0 opacity-20">
                  <Image src={LANDING_IMAGES.hero} alt="" fill className="object-cover mix-blend-overlay" sizes="800px" />
                </div>
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.25),transparent_55%)]" />
                <div className="relative z-10">
                  <Coins className="mx-auto mb-4 size-12 opacity-90" />
                  <h2 className="font-display mb-4 text-3xl font-extrabold md:text-4xl">Ready to trade everything?</h2>
                  <p className="mx-auto mb-8 max-w-lg text-orange-50">
                    Join thousands of traders on one platform — stocks, F&O, MCX, crypto, forex, and US equities.
                  </p>
                  <div className="flex flex-wrap justify-center gap-4">
                    <Button size="lg" className="bg-white text-orange-600 hover:bg-orange-50" asChild>
                      <Link href="/signup">Create free account</Link>
                    </Button>
                    <Button size="lg" variant="outline" className="border-white/50 bg-white/10 text-white hover:bg-white/20" asChild>
                      <Link href="/login">Login</Link>
                    </Button>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <footer className="border-t border-zinc-200 bg-zinc-50 py-12">
          <div className="container mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 md:flex-row">
            <AppBrand size="sm" />
            <p className="text-center text-sm text-zinc-500">
              © {new Date().getFullYear()} {appName}. All markets. One platform.
            </p>
            <div className="flex gap-6 text-sm text-zinc-500">
              <a href="#faq" className="hover:text-orange-500">FAQ</a>
              <Link href="/login" className="hover:text-orange-500">Login</Link>
              <Link href="/signup" className="hover:text-orange-500">Sign up</Link>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
