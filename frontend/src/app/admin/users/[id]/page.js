"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft, Save, Loader2, Check, X, Ban, ShieldCheck, BadgeCheck, Flag, ShieldOff, PauseCircle,
  User, Wallet, Sliders, BarChart3, Receipt, Shield, RefreshCw, Search, FileText, LogIn,
  Trash2, History, AlertTriangle, Users, ArrowDownToLine, Briefcase, KeyRound, Lock, Gift, IndianRupee,
  MessageSquare, CalendarClock, Pencil, Gauge,
} from "lucide-react";
import OnlineDot, { formatLastSeen } from "@/components/OnlineDot";
import AdminBalanceAdjustment from "@/components/admin/AdminBalanceAdjustment";
import AdminBonusAdjustment from "@/components/admin/AdminBonusAdjustment";
import AdminMarginAdjustment from "@/components/admin/AdminMarginAdjustment";
import AdminBrokerageEditor from "@/components/admin/AdminBrokerageEditor";
import AdminLeverageEditor from "@/components/admin/AdminLeverageEditor";
import AssignStaffPicker from "@/components/admin/AssignStaffPicker";
import SalesVisibilityToggle from "@/components/admin/SalesVisibilityToggle";
import { EditModal as OptionEditModal } from "@/components/admin/OptionPositionsPanel";
import { EditModal as StockEditModal } from "@/components/admin/StockPositionsPanel";
import { EditModal as MarketEditModal, MARKET_CONFIG } from "@/components/admin/MarketPositionsPanel";
import { startImpersonation } from "@/lib/impersonation";
import ClientIdBadge from "@/components/ClientIdBadge";
import SlTpCell from "@/components/admin/SlTpCell";
import CloseReasonBadge from "@/components/admin/CloseReasonBadge";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { useAppSettings } from "@/context/AppSettingsContext";
import { computePositionPnl, positionMarkPrice } from "@/lib/positionMarkPrice";
import { STATUS_STYLES as ACCOUNT_STATUS_STYLES, statusLabel } from "@/lib/userAccountStatus";
import AccountStatusConfirmModal from "@/components/admin/AccountStatusConfirmModal";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const HISTORY_PAGE_SIZE = 40;

const STATUS_STYLES = {
  ...ACCOUNT_STATUS_STYLES,
  completed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
};

const TABS = [
  { id: "profile", label: "Profile", icon: User },
  { id: "crm", label: "CRM Notes", icon: MessageSquare },
  { id: "referrals", label: "Referrals", icon: Gift },
  { id: "wallet", label: "Wallet & Policy", icon: Wallet },
  { id: "markets", label: "Markets", icon: Sliders },
  { id: "instruments", label: "Instruments", icon: BarChart3 },
  { id: "brokerage", label: "Brokerage", icon: Receipt },
  { id: "leverage", label: "Leverage", icon: Gauge },
  { id: "positions", label: "Positions", icon: Briefcase },
  { id: "trades", label: "Trade History", icon: History },
  { id: "funding", label: "Deposit / Withdraw", icon: ArrowDownToLine },
  { id: "security", label: "Security & IP", icon: Shield },
];

const ASSET_LABELS = {
  option: "Option",
  stock: "Stock",
  crypto: "Crypto",
  intl: "International",
  us_stock: "US Stock",
};

const SEGMENT_LABELS = {
  option: "Options",
  stock: "Stocks",
  mcx: "MCX",
  future: "Futures",
  crypto: "Crypto",
  forex: "Forex",
  comex: "Comex",
  indices: "Indices",
  us_stocks: "US Stocks",
  us_stock: "US Stocks",
};
const WALLET_FIELDS = [
  { key: "referral_wallet_balance", label: "Referral Wallet", step: "0.01" },
  { key: "bonus_usage_percent", label: "Bonus usage %", step: "0.01", hint: "Blank = global. Max % of order total from bonus wallet (e.g. 5)" },
  { key: "loss_limit_percent", label: "Max open loss % of wallet", step: "0.01", hint: "Blank = global. Example: 70 = close worst loss at 70% of wallet" },
  { key: "max_concurrent_sessions", label: "Max devices", step: "1", hint: "Blank = global · 0 = unlimited", camel: "maxConcurrentSessions" },
  { key: "policy_profit_exit_hold_minutes", label: "Exit Hold (min)", step: "1", hint: "Blank = global", camel: "policyProfitExitHoldMinutes" },
  { key: "policy_profit_sl_tp_hold_minutes", label: "SL/TP Hold (min)", step: "1", hint: "Blank = global", camel: "policyProfitSlTpHoldMinutes" },
];

const MARKET_CONTROLS = [
  { key: "enable_fds", camel: "enableFds", label: "Algo Trading" },
  { key: "enable_stocks", camel: "enableStocks", label: "Stocks" },
  { key: "enable_options", camel: "enableOptions", label: "Index Options (CE/PE)" },
  { key: "enable_mcx", camel: "enableMcx", label: "MCX" },
  { key: "enable_futures", camel: "enableFutures", label: "Index & Stock Futures" },
  { key: "enable_crypto", camel: "enableCrypto", label: "Crypto" },
  { key: "enable_forex", camel: "enableForex", label: "Forex" },
  { key: "enable_comex", camel: "enableComex", label: "COMEX" },
  { key: "enable_indices", camel: "enableIndices", label: "Global Indices (direct)" },
  { key: "enable_us_stocks", camel: "enableUsStocks", label: "US Stocks" },
  { key: "enable_deposits", camel: "enableDeposits", label: "Deposits (Add Money)" },
  { key: "enable_withdrawals", camel: "enableWithdrawals", label: "Withdrawals" },
  { key: "enable_limit_gtt", camel: "enableLimitGtt", label: "Limit / GTT / SL-TP Orders" },
];

function fmt(n) {
  return Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fieldVal(user, field) {
  if (field.camel) return user?.[field.camel];
  return user?.[field.key];
}

export default function AdminUserManagePage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const userId = params?.id;
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  const initialTab = (() => {
    const t = searchParams.get("tab");
    if (t && TABS.some((x) => x.id === t)) return t;
    return "profile";
  })();
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [user, setUser] = useState(null);
  const [instrumentAccess, setInstrumentAccess] = useState({ markets: [] });
  const [ipPeers, setIpPeers] = useState([]);
  const [referredUsers, setReferredUsers] = useState([]);
  const [referralCount, setReferralCount] = useState(0);
  const [referralSummary, setReferralSummary] = useState(null);
  const [referralEarnings, setReferralEarnings] = useState([]);
  const [referralTransfers, setReferralTransfers] = useState([]);
  const [referralsPage, setReferralsPage] = useState(1);
  const [referralsHasMore, setReferralsHasMore] = useState(false);
  const [referralsLoading, setReferralsLoading] = useState(false);
  const [earningsPage, setEarningsPage] = useState(1);
  const [earningsHasMore, setEarningsHasMore] = useState(false);
  const [referralSearch, setReferralSearch] = useState("");
  const [referralSearchInput, setReferralSearchInput] = useState("");

  const [profile, setProfile] = useState({ name: "", email: "", phone: "", distributorCode: "", referredByCode: "", ownReferCode: "" });
  const [wallet, setWallet] = useState({});
  const [markets, setMarkets] = useState({});
  const [instrumentSearch, setInstrumentSearch] = useState("");
  const [activeInstrumentMarket, setActiveInstrumentMarket] = useState("options");
  const [blockedDraft, setBlockedDraft] = useState({});
  const [lotLimitsDraft, setLotLimitsDraft] = useState({});
  const [impersonating, setImpersonating] = useState(false);
  const [destructiveAction, setDestructiveAction] = useState(null);
  const [destructivePassword, setDestructivePassword] = useState("");
  const [destructivePhrase, setDestructivePhrase] = useState("");
  const [destructiveLoading, setDestructiveLoading] = useState(false);
  const [destructiveError, setDestructiveError] = useState("");
  const [adminAccess, setAdminAccess] = useState(null);
  const [statusConfirm, setStatusConfirm] = useState(null);
  const [statusHistory, setStatusHistory] = useState([]);
  const [adminNewPassword, setAdminNewPassword] = useState("");
  const [adminNewMpin, setAdminNewMpin] = useState("");
  const [credMessage, setCredMessage] = useState("");

  // Trade history (lazy, chunks of 40)
  const [trades, setTrades] = useState([]);
  const [tradesPage, setTradesPage] = useState(0);
  const [tradesHasMore, setTradesHasMore] = useState(false);
  const [tradesTotal, setTradesTotal] = useState(0);
  const [tradesLoading, setTradesLoading] = useState(false);
  const [tradesLoaded, setTradesLoaded] = useState(false);
  const [tradesError, setTradesError] = useState("");

  // Deposit / withdraw history (lazy, chunks of 40)
  const [funding, setFunding] = useState([]);
  const [fundingPage, setFundingPage] = useState(0);
  const [fundingHasMore, setFundingHasMore] = useState(false);
  const [fundingTotal, setFundingTotal] = useState(0);
  const [fundingLoading, setFundingLoading] = useState(false);
  const [fundingLoaded, setFundingLoaded] = useState(false);
  const [fundingError, setFundingError] = useState("");

  // Positions (open / closed)
  const [positions, setPositions] = useState([]);
  const [positionsView, setPositionsView] = useState("open");
  const [positionsTotalPnl, setPositionsTotalPnl] = useState(0);
  const [positionsLoading, setPositionsLoading] = useState(false);
  const [positionsLoaded, setPositionsLoaded] = useState(false);
  const [positionsError, setPositionsError] = useState("");
  const [editPosition, setEditPosition] = useState(null);
  const appSettings = useAppSettings();
  const { getLtp, getBid, getAsk } = useLtp();
  const priceDeps = { getLtp, getBid, getAsk, appSettings };

  const positionTokens = useMemo(
    () =>
      positionsView === "open"
        ? positions.map((p) => String(p.instrumentToken || "").trim()).filter(Boolean)
        : [],
    [positions, positionsView]
  );
  useLtpTokens(positionTokens);

  const livePositions = useMemo(() => {
    if (positionsView !== "open") return positions;
    return positions.map((p) => {
      const enriched = {
        ...p,
        kind:
          p.assetClass === "stock" || p.assetClass === "us_stock"
            ? "stock"
            : p.assetClass === "option"
              ? "option"
              : p.assetClass,
        optionType: p.optionType,
        strikeId: p.strikeId,
        isMcx: p.isMcx,
        optionSpreadPercent: p.optionSpreadPercent,
        optionSpreadCapRs: p.optionSpreadCapRs,
        spreadDeviation: p.spreadDeviation,
      };
      const mark = positionMarkPrice(enriched, priceDeps);
      const pnl = computePositionPnl(enriched, priceDeps);
      return {
        ...p,
        ltp: mark != null ? mark : p.ltp,
        pnl: pnl ?? p.pnl ?? null,
      };
    });
  }, [positions, positionsView, getLtp, getBid, getAsk, appSettings]);

  const livePositionsTotalPnl = useMemo(() => {
    if (positionsView !== "open") return positionsTotalPnl;
    return livePositions.reduce((s, p) => s + (p.pnl != null ? Number(p.pnl) : 0), 0);
  }, [livePositions, positionsView, positionsTotalPnl]);

  // CRM notes (sales / RM comments + follow-ups)
  const [crmComments, setCrmComments] = useState([]);
  const [crmFollowUps, setCrmFollowUps] = useState([]);
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmLoaded, setCrmLoaded] = useState(false);
  const [crmError, setCrmError] = useState("");
  const [expandedFollowUpId, setExpandedFollowUpId] = useState(null);
  const [followUpActivity, setFollowUpActivity] = useState([]);
  const [followUpActivityLoading, setFollowUpActivityLoading] = useState(false);

  const selectTab = useCallback(
    (id) => {
      setTab(id);
      const params = new URLSearchParams(searchParams.toString());
      if (id === "profile") params.delete("tab");
      else params.set("tab", id);
      const q = params.toString();
      router.replace(q ? `/admin/users/${userId}?${q}` : `/admin/users/${userId}`, { scroll: false });
    },
    [router, searchParams, userId]
  );

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t && TABS.some((x) => x.id === t) && t !== tab) setTab(t);
  }, [searchParams, tab]);

  const localSuperAdmin = useMemo(() => {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      return u?.role === "super_admin";
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`${API_URL}/api/admin/me/permissions`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setAdminAccess(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token]);

  const isSuperAdmin = adminAccess ? !!adminAccess.isSuperAdmin : localSuperAdmin;
  const canManageUsersDestructive = adminAccess
    ? !!adminAccess.isSuperAdmin || !!adminAccess.permissions?.users
    : localSuperAdmin;

  const canLoginAsUser =
    isSuperAdmin
    && user
    && user.role !== "admin"
    && user.role !== "super_admin"
    && user.status === "approved";
  const canUseDestructiveActions =
    canManageUsersDestructive && user && (user.role === "user" || user.role === "distributor");

  const canManageCredentials = Boolean(
    user
    && user.role !== "super_admin"
    && (user.role !== "admin" || isSuperAdmin)
  );

  const loginAsUser = async () => {
    if (!canLoginAsUser || !token) return;
    if (!window.confirm(`Open the trading app as ${user.name}? Your admin session will be restored when you click Exit.`)) {
      return;
    }
    setImpersonating(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/impersonate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to login as user");
      startImpersonation({ token: data.token, user: data.user });
    } catch (e) {
      setError(e.message || "Failed to login as user");
      setImpersonating(false);
    }
  };

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" }),
    [token]
  );

  const load = useCallback(async (opts = {}) => {
    if (!userId || !token) return;
    const silent = opts.silent === true;
    if (!silent) setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/manage`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load user");
      const u = data.user;
      setUser(u);
      setInstrumentAccess(data.instrumentAccess || { markets: [] });
      setIpPeers(data.ipPeers || []);
      setProfile({
        name: u.name || "",
        email: u.email || "",
        phone: u.phone || "",
        distributorCode: u.distributorCode || "",
        referredByCode: u.referredByCode || "",
        ownReferCode: u.ownReferCode || "",
        role: u.role || "user",
        visibleToSales: !!u.visibleToSales,
        visibleToRm: !!u.visibleToRm,
        assignedSalesId: u.assignedSalesId ?? null,
        assignedRmId: u.assignedRmId ?? null,
        assignedSalesName: u.assignedSalesName || "",
        assignedRmName: u.assignedRmName || "",
        isDemo: !!u.isDemo,
      });
      setWallet(Object.fromEntries(WALLET_FIELDS.map((f) => {
        const raw = fieldVal(u, f);
        return [f.key, raw != null && raw !== "" ? String(raw) : ""];
      })));
      setMarkets(Object.fromEntries(MARKET_CONTROLS.map((m) => [m.key, !!u[m.camel]])));
      const draft = {};
      const limitsDraft = {};
      for (const m of data.instrumentAccess?.markets || []) {
        draft[m.id] = new Set((m.instruments || []).filter((i) => i.blocked).map((i) => i.id));
        limitsDraft[m.id] = Object.fromEntries(
          (m.instruments || [])
            .filter((i) => i.userOverride != null && i.userOverride !== "")
            .map((i) => [i.id, String(i.userOverride)])
        );
      }
      setBlockedDraft(draft);
      setLotLimitsDraft(limitsDraft);
      if (data.instrumentAccess?.markets?.length) {
        const firstEnabled = data.instrumentAccess.markets.find((m) => m.segmentEnabled);
        if (firstEnabled?.id) setActiveInstrumentMarket(firstEnabled.id);
      }
    } catch (e) {
      setError(e.message || "Load failed");
    } finally {
      setLoading(false);
    }
  }, [userId, token]);

  useEffect(() => { load(); }, [load]);

  const loadReferrals = useCallback(async ({
    page = 1,
    earningsPg = 1,
    appendUsers = false,
    appendEarnings = false,
    search = referralSearch,
  } = {}) => {
    if (!userId || !token) return;
    setReferralsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "50",
        earningsPage: String(earningsPg),
        earningsLimit: "50",
      });
      if (search) params.set("search", search);
      const res = await fetch(
        `${API_URL}/api/admin/users/${userId}/referrals?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load referrals");
      setReferralSummary(data.summary || null);
      setReferralCount(Number(data.referralCount) || Number(data.summary?.referralCount) || 0);
      setReferredUsers((previous) => {
        if (!appendUsers) return data.referredUsers || [];
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...(data.referredUsers || []).filter((item) => !seen.has(item.id))];
      });
      setReferralsPage(data.pagination?.page || page);
      setReferralsHasMore(!!data.pagination?.hasMore);
      setReferralEarnings((previous) => {
        if (!appendEarnings) return data.earnings || [];
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...(data.earnings || []).filter((item) => !seen.has(item.id))];
      });
      setEarningsPage(data.earningsPagination?.page || earningsPg);
      setEarningsHasMore(!!data.earningsPagination?.hasMore);
      if (!appendEarnings) setReferralTransfers(data.transfers || []);
    } catch (e) {
      setError(e.message || "Failed to load referrals");
    } finally {
      setReferralsLoading(false);
    }
  }, [userId, token, referralSearch]);

  useEffect(() => {
    if (tab === "referrals" || tab === "profile") loadReferrals({ page: 1, earningsPg: 1 });
  }, [tab, loadReferrals]);

  const loadTrades = useCallback(async (page, { append = false } = {}) => {
    if (!userId || !token) return;
    setTradesLoading(true);
    setTradesError("");
    try {
      const params = new URLSearchParams({
        user_id: String(userId),
        page: String(page),
        limit: String(HISTORY_PAGE_SIZE),
        status: "all",
        segment: "all",
      });
      const res = await fetch(`${API_URL}/api/admin/trade-history?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load trade history");
      const rows = data.trades || [];
      setTrades((prev) => {
        if (!append) return rows;
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...rows.filter((t) => !seen.has(t.id))];
      });
      const pag = data.pagination || {};
      const pageNum = Number(pag.page) || page;
      const totalPages = Number(pag.totalPages) || 1;
      setTradesPage(pageNum);
      setTradesTotal(Number(pag.total) || rows.length);
      setTradesHasMore(pageNum < totalPages);
      setTradesLoaded(true);
    } catch (e) {
      setTradesError(e.message || "Failed to load trade history");
      if (!append) setTrades([]);
    } finally {
      setTradesLoading(false);
    }
  }, [userId, token]);

  const loadFunding = useCallback(async (page, { append = false } = {}) => {
    if (!userId || !token) return;
    setFundingLoading(true);
    setFundingError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(HISTORY_PAGE_SIZE),
      });
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/funding-history?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load deposit/withdraw history");
      const rows = data.items || [];
      setFunding((prev) => {
        if (!append) return rows;
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...rows.filter((r) => !seen.has(r.id))];
      });
      const pag = data.pagination || {};
      setFundingPage(Number(pag.page) || page);
      setFundingTotal(Number(pag.total) || rows.length);
      setFundingHasMore(!!pag.hasMore);
      setFundingLoaded(true);
    } catch (e) {
      setFundingError(e.message || "Failed to load deposit/withdraw history");
      if (!append) setFunding([]);
    } finally {
      setFundingLoading(false);
    }
  }, [userId, token]);

  const loadCrmNotes = useCallback(async () => {
    if (!userId || !token) return;
    setCrmLoading(true);
    setCrmError("");
    try {
      const [commentsRes, followUpsRes] = await Promise.all([
        fetch(`${API_URL}/api/admin/users/${userId}/comments`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/api/admin/users/${userId}/follow-ups`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const commentsData = await commentsRes.json();
      const followUpsData = await followUpsRes.json();
      if (!commentsRes.ok) throw new Error(commentsData.error || "Failed to load comments");
      if (!followUpsRes.ok) throw new Error(followUpsData.error || "Failed to load follow-ups");
      setCrmComments(commentsData.comments || []);
      setCrmFollowUps(followUpsData.followUps || []);
      setCrmLoaded(true);
    } catch (e) {
      setCrmError(e.message || "Failed to load CRM notes");
      setCrmComments([]);
      setCrmFollowUps([]);
    } finally {
      setCrmLoading(false);
    }
  }, [userId, token]);

  // Lazy-load history tabs only when opened
  useEffect(() => {
    if (tab === "trades" && !tradesLoaded && !tradesLoading) {
      loadTrades(1, { append: false });
    }
  }, [tab, tradesLoaded, tradesLoading, loadTrades]);

  useEffect(() => {
    if (tab === "funding" && !fundingLoaded && !fundingLoading) {
      loadFunding(1, { append: false });
    }
  }, [tab, fundingLoaded, fundingLoading, loadFunding]);

  const loadPositions = useCallback(async ({ silent = false, status = positionsView } = {}) => {
    if (!userId || !token) return;
    if (!silent) setPositionsLoading(true);
    if (!silent) setPositionsError("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/positions?status=${encodeURIComponent(status)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load positions");
      setPositions(data.positions || []);
      setPositionsTotalPnl(Number(data.totalPnl) || 0);
      setPositionsLoaded(true);
    } catch (e) {
      if (!silent) {
        setPositionsError(e.message || "Failed to load positions");
        setPositions([]);
        setPositionsTotalPnl(0);
      }
    } finally {
      if (!silent) setPositionsLoading(false);
    }
  }, [userId, token, positionsView]);

  useEffect(() => {
    if (tab !== "positions") return undefined;
    loadPositions({ status: positionsView });
    if (positionsView !== "open") return undefined;
    const id = setInterval(() => loadPositions({ silent: true, status: "open" }), 4000);
    return () => clearInterval(id);
  }, [tab, positionsView, loadPositions]);

  useEffect(() => {
    if (tab === "crm" && !crmLoaded && !crmLoading) loadCrmNotes();
  }, [tab, crmLoaded, crmLoading, loadCrmNotes]);

  // Reset history caches when switching users
  useEffect(() => {
    setTrades([]);
    setTradesLoaded(false);
    setTradesPage(0);
    setTradesHasMore(false);
    setTradesTotal(0);
    setTradesError("");
    setFunding([]);
    setFundingLoaded(false);
    setFundingPage(0);
    setFundingHasMore(false);
    setFundingTotal(0);
    setFundingError("");
    setPositions([]);
    setPositionsTotalPnl(0);
    setPositionsLoaded(false);
    setPositionsError("");
    setPositionsView("open");
    setEditPosition(null);
    setCrmComments([]);
    setCrmFollowUps([]);
    setCrmLoaded(false);
    setCrmError("");
    setExpandedFollowUpId(null);
    setFollowUpActivity([]);
  }, [userId]);

  const marketConfigFor = (pos) => {
    if (pos.assetClass === "crypto") return MARKET_CONFIG.crypto;
    if (pos.assetClass === "us_stock") return MARKET_CONFIG.us_stock;
    if (pos.assetClass === "intl") {
      const m = String(pos.market || "").toLowerCase();
      return MARKET_CONFIG[m] || MARKET_CONFIG.international;
    }
    return null;
  };

  const panelKindFor = (pos) => {
    if (pos.assetClass === "option") return "option";
    if (pos.assetClass === "stock") return "stock";
    if (pos.assetClass === "crypto") return "crypto";
    if (pos.assetClass === "us_stock") return "us_stock";
    if (pos.assetClass === "intl") return "international";
    return pos.assetClass;
  };

  const openEditPosition = (p) => {
    const panelKind = panelKindFor(p);
    setEditPosition({
      ...p,
      lots: p.lots ?? p.quantity,
      panelKind,
      userName: user?.name,
      userEmail: user?.email,
      clientId: user?.clientId,
    });
  };

  const loadFollowUpActivity = async (followUpId) => {
    if (!userId || !token) return;
    if (expandedFollowUpId === followUpId) {
      setExpandedFollowUpId(null);
      setFollowUpActivity([]);
      return;
    }
    setExpandedFollowUpId(followUpId);
    setFollowUpActivityLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/follow-ups/${followUpId}/activity`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load activity");
      setFollowUpActivity(data.activity || []);
    } catch {
      setFollowUpActivity([]);
    } finally {
      setFollowUpActivityLoading(false);
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/profile`, {
        method: "PATCH", headers: authHeaders,
        body: JSON.stringify({
          name: profile.name,
          email: profile.email,
          phone: profile.phone,
          distributor_code: profile.distributorCode || null,
          referred_by_code: profile.referredByCode || null,
          own_refer_code: profile.ownReferCode || null,
          is_demo: !!profile.isDemo,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save profile failed");

      let finalUser = data.user;
      if (profile.role !== user.role) {
        const resRole = await fetch(`${API_URL}/api/admin/users/${userId}/role`, {
          method: "PATCH", headers: authHeaders,
          body: JSON.stringify({ role: profile.role }),
        });
        const dataRole = await resRole.json();
        if (!resRole.ok) throw new Error(dataRole.error || "Save role failed");
        finalUser = dataRole.user;
      }

      setUser(finalUser);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const saveWallet = async () => {
    setSaving(true);
    setError("");
    try {
      const body = Object.fromEntries(WALLET_FIELDS.map((f) => {
        const v = wallet[f.key];
        if (f.key.startsWith("policy_") || f.key === "loss_limit_percent" || f.key === "max_concurrent_sessions") {
          return [f.key, v === "" ? null : Number(v)];
        }
        return [f.key, v === "" ? 0 : Number(v)];
      }));
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/wallet`, {
        method: "PATCH", headers: authHeaders, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setUser(data.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const saveMarkets = async () => {
    if (
      markets.enable_limit_gtt === false
      && ![false, 0, "0"].includes(user?.enableLimitGtt)
    ) {
      const confirmed = window.confirm(
        "Disable all Limit, GTT and SL/TP orders for this user? Existing pending orders will be cancelled."
      );
      if (!confirmed) return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/controls`, {
        method: "PATCH", headers: authHeaders, body: JSON.stringify(markets),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setUser(data.user);
      const cancelled = Object.values(data.cancelledOrders || {}).reduce((sum, value) => sum + Number(value || 0), 0);
      if (cancelled > 0) window.alert(`${cancelled} pending limit/GTT order(s) were cancelled.`);
      await load({ silent: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const saveInstrumentMarket = async (marketId) => {
    setSaving(true);
    setError("");
    try {
      const blockedIds = [...(blockedDraft[marketId] || [])];
      const lotLimits = lotLimitsDraft[marketId] || {};
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/instrument-access`, {
        method: "PATCH", headers: authHeaders,
        body: JSON.stringify({ market: marketId, blockedIds, lotLimits }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setInstrumentAccess(data.instrumentAccess || { markets: [] });
      const limitsDraft = {};
      for (const m of data.instrumentAccess?.markets || []) {
        limitsDraft[m.id] = Object.fromEntries(
          (m.instruments || [])
            .filter((i) => i.userOverride != null && i.userOverride !== "")
            .map((i) => [i.id, String(i.userOverride)])
        );
      }
      setLotLimitsDraft(limitsDraft);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const setInstrumentLotLimit = (marketId, instrumentId, value) => {
    setLotLimitsDraft((prev) => ({
      ...prev,
      [marketId]: {
        ...(prev[marketId] || {}),
        [instrumentId]: value,
      },
    }));
  };

  const loadStatusHistory = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/status-history`, {
        headers: authHeaders,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setStatusHistory(data.events || []);
    } catch {
      /* ignore */
    }
  }, [userId, authHeaders]);

  useEffect(() => {
    if (userId) loadStatusHistory();
  }, [userId, loadStatusHistory]);

  const requestStatusChange = (status) => {
    if (!user) return;
    if (["rejected", "suspended"].includes(status)) {
      setStatusConfirm(status);
      return;
    }
    patchStatus(status);
  };

  const patchStatus = async (status) => {
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/status`, {
        method: "PATCH", headers: authHeaders, body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setUser((p) => ({ ...p, ...data.user }));
      setStatusConfirm(null);
      loadStatusHistory();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const patchKyc = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/kyc`, {
        method: "PATCH", headers: authHeaders,
        body: JSON.stringify({ kyc_status: user.kyc_status === 1 ? 0 : 1 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setUser(data.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const patchIpFlag = async (action) => {
    if (!confirm("Continue with this IP flag action?")) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/ip-flag`, {
        method: "PATCH", headers: authHeaders, body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setUser(data.user);
      await load({ silent: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const adminResetPassword = async () => {
    if (!canManageCredentials) return;
    const pwd = adminNewPassword.trim();
    if (pwd.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    if (!window.confirm(`Set a new login password for ${user.name}? All their sessions will be closed.`)) return;
    setSaving(true);
    setError("");
    setCredMessage("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/reset-password`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ newPassword: pwd }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset password");
      setAdminNewPassword("");
      setCredMessage(data.message || "Password updated");
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const adminSetMpin = async () => {
    if (!canManageCredentials) return;
    const mpin = adminNewMpin.replace(/\D/g, "");
    if (!/^\d{4}$/.test(mpin)) {
      setError("MPIN must be exactly 4 digits");
      return;
    }
    if (!window.confirm(`Set MPIN for ${user.name}? No current MPIN required.`)) return;
    setSaving(true);
    setError("");
    setCredMessage("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/mpin`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ mpin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to set MPIN");
      setAdminNewMpin("");
      setUser((p) => ({ ...p, hasMpin: true }));
      setCredMessage(data.message || "MPIN set");
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const adminClearMpin = async () => {
    if (!canManageCredentials || !user?.hasMpin) return;
    if (!window.confirm(`Remove MPIN for ${user.name}?`)) return;
    setSaving(true);
    setError("");
    setCredMessage("");
    try {
      const res = await fetch(`${API_URL}/api/admin/users/${userId}/mpin`, {
        method: "DELETE",
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove MPIN");
      setUser((p) => ({ ...p, hasMpin: false }));
      setCredMessage(data.message || "MPIN removed");
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const closeDestructiveModal = () => {
    if (destructiveLoading) return;
    setDestructiveAction(null);
    setDestructivePassword("");
    setDestructivePhrase("");
    setDestructiveError("");
  };

  const runDestructiveAction = async () => {
    if (!destructiveAction || !canUseDestructiveActions) return;
    const deletingAccount = destructiveAction === "delete";
    const requiredPhrase = deletingAccount ? "DELETE ACCOUNT" : "CLEAR TRADING HISTORY";
    if (destructivePhrase !== requiredPhrase || !destructivePassword) return;

    setDestructiveLoading(true);
    setDestructiveError("");
    try {
      const endpoint = deletingAccount
        ? `${API_URL}/api/admin/users/${userId}`
        : `${API_URL}/api/admin/users/${userId}/trading-records`;
      const res = await fetch(endpoint, {
        method: "DELETE",
        headers: authHeaders,
        body: JSON.stringify({
          password: destructivePassword,
          confirmation: destructivePhrase,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Destructive action failed");
      if (deletingAccount) {
        router.push("/admin/users");
        return;
      }
      setDestructiveAction(null);
      setDestructivePassword("");
      setDestructivePhrase("");
      await load({ silent: true });
      window.alert(
        `${data.message}. Open positions preserved: ${data.preserved?.openPositions || 0}. Pending orders preserved: ${data.preserved?.pendingOrders || 0}.`
      );
    } catch (e) {
      setDestructiveError(e.message || "Destructive action failed");
    } finally {
      setDestructiveLoading(false);
    }
  };

  const toggleInstrument = (marketId, instrumentId) => {
    setBlockedDraft((prev) => {
      const next = { ...prev };
      const set = new Set(next[marketId] || []);
      if (set.has(instrumentId)) set.delete(instrumentId);
      else set.add(instrumentId);
      next[marketId] = set;
      return next;
    });
  };

  const enabledInstrumentMarkets = useMemo(
    () => (instrumentAccess.markets || []).filter((m) => m.segmentEnabled),
    [instrumentAccess.markets]
  );
  const activeMarket = enabledInstrumentMarkets.find((m) => m.id === activeInstrumentMarket)
    || enabledInstrumentMarkets[0];
  const filteredInstruments = (activeMarket?.instruments || []).filter((inst) => {
    if (!instrumentSearch.trim()) return true;
    const q = instrumentSearch.toLowerCase();
    return String(inst.name || "").toLowerCase().includes(q);
  });

  if (loading && !user) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="py-16 text-center">
        <p className="text-zinc-500">{error || "User not found"}</p>
        <Link href="/admin/users" className="mt-4 inline-block text-sm text-primary hover:underline">Back to users</Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto pb-16">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 mb-3">
            <ArrowLeft className="size-4" /> Back to users
          </Link>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-foreground flex items-center gap-2">
            <OnlineDot online={!!user.isOnline} size="md" />
            {user.name}
          </h1>
          <p className={`text-xs mt-1 font-medium ${user.isOnline ? "text-emerald-600" : "text-zinc-400"}`}>
            {user.isOnline ? "Online now" : `Last seen ${formatLastSeen(user.lastSeenAt)}`}
          </p>
          <div className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>{user.email || user.phone}</span>
            <ClientIdBadge clientId={user.clientId} textClassName="font-mono text-xs font-semibold tracking-wide text-zinc-800 dark:text-zinc-200" />
            <span className="text-zinc-400">· #{user.id}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[user.status] || ""}`}>
              {statusLabel(user.status)}
            </span>
            {user.kyc_status === 1 && <span className="rounded-full bg-blue-100 dark:bg-blue-950/50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300">KYC Verified</span>}
            {user.ipFlagged && <span className="rounded-full bg-orange-100 dark:bg-orange-950/50 px-2.5 py-0.5 text-xs font-semibold text-orange-700 dark:text-orange-300">Shared IP</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.status === "pending" && (
            <>
              <button onClick={() => requestStatusChange("approved")} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"><Check className="size-4" /> Approve</button>
              <button onClick={() => requestStatusChange("rejected")} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white"><X className="size-4" /> Reject</button>
            </>
          )}
          {user.status === "approved" && (
            <button onClick={() => requestStatusChange("suspended")} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white"><PauseCircle className="size-4" /> Suspend / Stop</button>
          )}
          {(user.status === "rejected" || user.status === "suspended") && (
            <button onClick={() => requestStatusChange("approved")} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"><ShieldCheck className="size-4" /> Re-approve</button>
          )}
          <button onClick={() => load({ silent: true })} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-border px-3 py-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300"><RefreshCw className="size-4" /> Refresh</button>
          {canLoginAsUser && (
            <button
              type="button"
              onClick={loginAsUser}
              disabled={impersonating || saving}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-400 disabled:opacity-50"
              title="Super admin only — open dashboard as this user"
            >
              {impersonating ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
              Login as user
            </button>
          )}
          <Link href={`/admin/users/${userId}/report`} className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 dark:bg-zinc-100 px-3 py-2 text-xs font-semibold text-white dark:text-zinc-900 hover:opacity-90">
            <FileText className="size-4" /> Full Report
          </Link>
          <button type="button" onClick={() => selectTab("positions")} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-border px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50">
            <Briefcase className="size-4" /> Positions
          </button>
          <button type="button" onClick={() => selectTab("trades")} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-border px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50">
            <History className="size-4" /> Trades
          </button>
          <button type="button" onClick={() => selectTab("funding")} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-border px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50">
            <ArrowDownToLine className="size-4" /> Deposit / Withdraw
          </button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

      <div className="mb-6 overflow-x-auto">
        <div className="inline-flex min-w-full rounded-2xl border border-zinc-200 bg-zinc-100/90 p-1 dark:border-border dark:bg-zinc-900/80 sm:min-w-0">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => selectTab(id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                tab === id
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50"
                  : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              <Icon className="size-4 opacity-80" />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-200 dark:border-border bg-card shadow-sm p-5 sm:p-6">
        {tab === "profile" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Profile & Referral</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { key: "name", label: "Name" },
                { key: "email", label: "Email" },
                { key: "phone", label: "Phone" },
                { key: "ownReferCode", label: "Own Referral Code" },
                { key: "referredByCode", label: "Referred By Code" },
                { key: "distributorCode", label: "Distributor Code" },
              ].map(({ key, label }) => (
                <label key={key} className="block text-sm">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">{label}</span>
                  <input
                    value={profile[key] || ""}
                    onChange={(e) => setProfile((p) => ({ ...p, [key]: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-3 py-2 text-sm text-zinc-900 dark:text-foreground outline-none focus:border-primary"
                  />
                </label>
              ))}

              <label className="block text-sm">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">Role</span>
                <select
                  value={profile.role || "user"}
                  onChange={(e) => setProfile((p) => ({ ...p, role: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-3 py-2 text-sm text-zinc-900 dark:text-foreground outline-none focus:border-primary"
                >
                  <option value="user">User (Client)</option>
                  <option value="admin">Admin (limited)</option>
                  <option value="super_admin">Super Admin</option>
                  <option value="distributor">Distributor</option>
                  <option value="sales">Sales (Staff)</option>
                  <option value="rm">Retention Manager (RM Staff)</option>
                </select>
              </label>

              {user.role === "user" && (
                <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-3 sm:col-span-2 dark:border-amber-900/40 dark:bg-amber-950/20">
                  <input
                    type="checkbox"
                    checked={!!profile.isDemo}
                    onChange={(e) => setProfile((p) => ({ ...p, isDemo: e.target.checked }))}
                    className="mt-0.5 size-4 rounded border-zinc-300"
                  />
                  <span>
                    <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-200">Demo account</span>
                    <span className="mt-0.5 block text-xs text-zinc-500">
                      Demo users are excluded from admin dashboard P&amp;L (totals, charts, top profit/loss lists).
                    </span>
                  </span>
                </label>
              )}

              <div className="flex flex-col justify-center gap-4 sm:col-span-2 pt-2">
                <div>
                  <p className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Sales visibility
                  </p>
                  <p className="mb-2 text-xs text-zinc-500">
                    New users are visible to all Sales by default. Turn off to hide this client from every Sales panel.
                  </p>
                  {user.role === "user" ? (
                    <SalesVisibilityToggle
                      user={{
                        id: user.id,
                        role: user.role,
                        name: user.name,
                        visibleToSales: profile.visibleToSales ?? user.visibleToSales,
                      }}
                      token={token}
                      apiBase={API_URL}
                      compact={false}
                      onUpdated={(updated) => {
                        setUser(updated);
                        setProfile((p) => ({
                          ...p,
                          visibleToSales: !!updated.visibleToSales,
                        }));
                      }}
                    />
                  ) : (
                    <p className="text-xs text-zinc-400">Only trading clients (role: user) appear in Sales panels.</p>
                  )}
                </div>

                <div>
                  <p className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Assign RM
                  </p>
                  <p className="mb-2 text-xs text-zinc-500">
                    Choose which Retention Manager can see this client. Only that RM will see them in the RM panel.
                  </p>
                  <AssignStaffPicker
                    user={{
                      id: user.id,
                      assignedRmId: profile.assignedRmId ?? user.assignedRmId,
                      assignedRmName: profile.assignedRmName || user.assignedRmName,
                    }}
                    token={token}
                    apiBase={API_URL}
                    onAssigned={(updated) => {
                      setUser(updated);
                      setProfile((p) => ({
                        ...p,
                        visibleToRm: !!updated.visibleToRm,
                        assignedRmId: updated.assignedRmId ?? null,
                        assignedRmName: updated.assignedRmName || "",
                      }));
                    }}
                  />
                </div>
              </div>
            </div>
            <button onClick={saveProfile} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              <Save className="size-4" /> {saving ? "Saving…" : "Save Profile"}
            </button>

            <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-border dark:bg-zinc-900/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-foreground">Referral program</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Code: <span className="font-mono font-semibold">{profile.ownReferCode || "—"}</span>
                    {referralCount > 0 ? ` · ${referralCount} referred user${referralCount === 1 ? "" : "s"}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("referrals")}
                  className="inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-white px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/5 dark:bg-zinc-900"
                >
                  <Gift className="size-3.5" /> View referral history
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === "crm" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">CRM Notes</h2>
                <p className="text-xs text-zinc-500 mt-0.5">Comments and follow-ups added by sales / RM staff for this client</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/admin/crm-notes?search=${encodeURIComponent(user?.email || user?.name || "")}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10"
                >
                  Open in CRM hub
                </Link>
                <button
                type="button"
                onClick={loadCrmNotes}
                disabled={crmLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-border dark:text-zinc-300"
              >
                <RefreshCw className={`size-3.5 ${crmLoading ? "animate-spin" : ""}`} /> Refresh
              </button>
              </div>
            </div>

            {crmError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{crmError}</div>
            )}

            {crmLoading && !crmLoaded ? (
              <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>
            ) : (
              <>
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-foreground flex items-center gap-2 mb-3">
                    <MessageSquare className="size-4" /> Staff Comments ({crmComments.length})
                  </h3>
                  {crmComments.length === 0 ? (
                    <p className="text-sm text-zinc-400 py-4 text-center rounded-xl border border-dashed border-zinc-200 dark:border-border">No staff comments yet</p>
                  ) : (
                    <div className="space-y-3">
                      {crmComments.map((c) => (
                        <div key={c.id} className="rounded-xl border border-zinc-100 bg-zinc-50/50 p-4 dark:border-zinc-800 dark:bg-zinc-900/30">
                          <div className="flex items-center justify-between text-xs text-zinc-500 mb-2">
                            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                              {c.authorName} ({c.authorRole})
                            </span>
                            <span>
                              {new Date(c.createdAt).toLocaleString("en-IN", {
                                day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
                              })}
                            </span>
                          </div>
                          <p className="text-sm text-zinc-800 dark:text-zinc-300 whitespace-pre-wrap">{c.comment}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-border">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-foreground flex items-center gap-2 mb-3">
                    <CalendarClock className="size-4" /> Follow-ups ({crmFollowUps.length})
                  </h3>
                  {crmFollowUps.length === 0 ? (
                    <p className="text-sm text-zinc-400 py-4 text-center rounded-xl border border-dashed border-zinc-200 dark:border-border">No follow-ups scheduled</p>
                  ) : (
                    <div className="space-y-3">
                      {crmFollowUps.map((f) => (
                        <div key={f.id} className="rounded-xl border border-zinc-200 dark:border-border overflow-hidden">
                          <div className="p-4 bg-white dark:bg-zinc-900/40">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-zinc-900 dark:text-foreground">{f.summary}</p>
                                <p className="text-xs text-zinc-500 mt-1">
                                  By {f.creatorName} ({f.creatorRole}) ·{" "}
                                  {f.scheduledDate}
                                  {f.scheduledTime ? ` ${f.scheduledTime}` : ""}
                                </p>
                                {f.latestNote && f.latestNote !== f.summary ? (
                                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-2">Latest note: {f.latestNote}</p>
                                ) : null}
                              </div>
                              <span className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                f.status === "completed" ? STATUS_STYLES.completed
                                  : f.status === "cancelled" ? "bg-zinc-100 text-zinc-500"
                                  : f.isOverdue ? "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300"
                                  : STATUS_STYLES.pending
                              }`}>
                                {f.isOverdue && f.status === "pending" ? "overdue" : f.status}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => loadFollowUpActivity(f.id)}
                              className="mt-3 text-xs font-semibold text-primary hover:underline"
                            >
                              {expandedFollowUpId === f.id ? "Hide activity" : "View activity timeline"}
                            </button>
                          </div>
                          {expandedFollowUpId === f.id && (
                            <div className="border-t border-zinc-100 dark:border-border bg-zinc-50/80 dark:bg-zinc-900/60 px-4 py-3">
                              {followUpActivityLoading ? (
                                <div className="flex justify-center py-4"><Loader2 className="size-4 animate-spin text-primary" /></div>
                              ) : followUpActivity.length === 0 ? (
                                <p className="text-xs text-zinc-500 py-2">No activity recorded</p>
                              ) : (
                                <div className="space-y-2">
                                  {followUpActivity.map((a) => (
                                    <div key={a.id} className="text-xs">
                                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">{a.actorName}</span>
                                      <span className="text-zinc-500"> · {a.action}</span>
                                      {a.note ? <span className="text-zinc-600 dark:text-zinc-400"> — {a.note}</span> : null}
                                      <span className="text-zinc-400 block mt-0.5">
                                        {new Date(a.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === "referrals" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Referral History</h2>
                <p className="mt-1 text-sm text-zinc-500">
                  Referred users, commission earned per signup/deposit, and wallet transfers
                </p>
              </div>
              {referralsLoading && <Loader2 className="size-5 animate-spin text-primary" />}
            </div>

            {referralSummary && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-border dark:bg-zinc-900/50">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Referral code</p>
                  <p className="mt-1 font-mono text-lg font-bold text-zinc-900 dark:text-foreground">
                    {referralSummary.ownReferCode || "—"}
                  </p>
                  {referralSummary.referredByCode && (
                    <p className="mt-1 text-xs text-zinc-500">Joined via {referralSummary.referredByCode}</p>
                  )}
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-border dark:bg-zinc-900/50">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Referred users</p>
                  <p className="mt-1 text-2xl font-bold text-zinc-900 dark:text-foreground">{referralCount}</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {referralSummary.rewardedDepositsCount} rewarded deposit{referralSummary.rewardedDepositsCount === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/40 dark:bg-emerald-950/20">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Total earned</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-800 dark:text-emerald-300">
                    ₹{fmt(referralSummary.totalEarnings)}
                  </p>
                  <p className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-400/80">
                    {referralSummary.commissionPercent}% commission
                    {referralSummary.commissionCap > 0 ? ` · cap ₹${fmt(referralSummary.commissionCap)}` : ""}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-border dark:bg-zinc-900/50">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Referral wallet</p>
                  <p className="mt-1 text-2xl font-bold text-zinc-900 dark:text-foreground">
                    ₹{fmt(referralSummary.referralWalletBalance)}
                  </p>
                  {referralSummary.pendingTransferAmount > 0 && (
                    <p className="mt-1 text-xs text-amber-600">
                      ₹{fmt(referralSummary.pendingTransferAmount)} pending transfer
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-border">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-border dark:bg-zinc-900/50">
                <div>
                  <h3 className="flex items-center gap-2 font-bold text-zinc-900 dark:text-foreground">
                    <IndianRupee className="size-4 text-primary" /> Earnings history
                  </h3>
                  <p className="mt-0.5 text-xs text-zinc-500">Commission credited on first approved deposit</p>
                </div>
              </div>
              {referralEarnings.length === 0 && !referralsLoading ? (
                <p className="px-4 py-8 text-center text-sm text-zinc-400">No referral earnings yet</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-border">
                        <th className="px-4 py-3 font-semibold">Date</th>
                        <th className="px-4 py-3 font-semibold">Referred user</th>
                        <th className="px-4 py-3 font-semibold text-right">Deposit</th>
                        <th className="px-4 py-3 font-semibold text-right">Rate</th>
                        <th className="px-4 py-3 font-semibold text-right">Earned</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-border">
                      {referralEarnings.map((row) => (
                        <tr key={row.id} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/30">
                          <td className="whitespace-nowrap px-4 py-3 text-zinc-600 dark:text-zinc-400">
                            {new Date(row.createdAt).toLocaleString("en-IN")}
                          </td>
                          <td className="px-4 py-3">
                            <Link href={`/admin/users/${row.referredUserId}`} className="font-semibold text-zinc-900 hover:text-primary dark:text-foreground">
                              {row.referredUserName}
                            </Link>
                            <p className="text-xs text-zinc-500">#{row.referredUserId}</p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono">₹{fmt(row.depositAmount)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">{row.commissionPercent}%</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                            ₹{fmt(row.commissionAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {earningsHasMore && (
                <button
                  type="button"
                  onClick={() => loadReferrals({ page: referralsPage, earningsPg: earningsPage + 1, appendEarnings: true })}
                  disabled={referralsLoading}
                  className="flex w-full items-center justify-center gap-2 border-t border-zinc-200 px-4 py-3 text-xs font-semibold text-primary hover:bg-primary/5 disabled:opacity-50 dark:border-border"
                >
                  {referralsLoading && <Loader2 className="size-4 animate-spin" />}
                  Load more earnings
                </button>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-border">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-border dark:bg-zinc-900/50">
                <div>
                  <h3 className="flex items-center gap-2 font-bold text-zinc-900 dark:text-foreground">
                    <Users className="size-4 text-primary" /> Referred users
                  </h3>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {referralCount} account{referralCount === 1 ? "" : "s"} · total earned per user
                  </p>
                </div>
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setReferralSearch(referralSearchInput.trim());
                    loadReferrals({ page: 1, earningsPg: 1, search: referralSearchInput.trim() });
                  }}
                >
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
                    <input
                      value={referralSearchInput}
                      onChange={(e) => setReferralSearchInput(e.target.value)}
                      placeholder="Search name, email, phone…"
                      className="w-48 rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-primary dark:border-border dark:bg-zinc-900"
                    />
                  </div>
                  <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white">Search</button>
                </form>
              </div>

              {referredUsers.length === 0 && !referralsLoading ? (
                <p className="px-4 py-8 text-center text-sm text-zinc-400">No referred users yet</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-border">
                  {referredUsers.map((referred) => (
                    <div key={referred.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <OnlineDot online={referred.isOnline} />
                          <Link href={`/admin/users/${referred.id}`} className="truncate text-sm font-semibold text-zinc-900 hover:text-primary dark:text-foreground">
                            {referred.name}
                          </Link>
                          <span className="text-[10px] font-medium uppercase text-zinc-400">#{referred.id}</span>
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${STATUS_STYLES[referred.status] || STATUS_STYLES.pending}`}>
                            {referred.status}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-zinc-500">
                          {referred.email || referred.phone || "No contact"} · Joined {new Date(referred.createdAt).toLocaleDateString("en-IN")}
                          {referred.mainWalletBalance > 0 ? ` · Wallet ₹${fmt(referred.mainWalletBalance)}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                          ₹{fmt(referred.totalCommission)}
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          {referred.rewardCount > 0
                            ? `${referred.rewardCount} rewarded deposit${referred.rewardCount === 1 ? "" : "s"}`
                            : "No deposit reward yet"}
                        </p>
                        {referred.lastRewardAt && (
                          <p className="text-[10px] text-zinc-400">
                            Last reward {new Date(referred.lastRewardAt).toLocaleDateString("en-IN")}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {referralsHasMore && (
                <button
                  type="button"
                  onClick={() => loadReferrals({ page: referralsPage + 1, earningsPg: earningsPage, appendUsers: true })}
                  disabled={referralsLoading}
                  className="flex w-full items-center justify-center gap-2 border-t border-zinc-200 px-4 py-3 text-xs font-semibold text-primary hover:bg-primary/5 disabled:opacity-50 dark:border-border"
                >
                  {referralsLoading && <Loader2 className="size-4 animate-spin" />}
                  Load next 50 referred users
                </button>
              )}
            </div>

            {referralTransfers.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-border">
                <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-border dark:bg-zinc-900/50">
                  <h3 className="font-bold text-zinc-900 dark:text-foreground">Wallet transfers</h3>
                  <p className="mt-0.5 text-xs text-zinc-500">Referral wallet → main wallet requests</p>
                </div>
                <div className="divide-y divide-zinc-100 dark:divide-border">
                  {referralTransfers.map((tr) => (
                    <div key={tr.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                      <div>
                        <p className="font-mono text-xs text-zinc-500">{tr.reference}</p>
                        <p className="text-xs text-zinc-500">{new Date(tr.createdAt).toLocaleString("en-IN")}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold">₹{fmt(tr.amount)}</p>
                        <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${STATUS_STYLES[tr.status] || STATUS_STYLES.pending}`}>
                          {tr.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="border-t border-zinc-200 px-4 py-2 dark:border-border">
                  <Link href="/admin/referral-transfers" className="text-xs font-semibold text-primary hover:underline">
                    Manage all referral transfers →
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "wallet" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Wallet, Risk & Exit Policy</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg bg-zinc-50 dark:bg-zinc-900/50 p-3 text-sm">
                <p className="text-zinc-500">Margin Used</p>
                <p className="font-mono font-bold text-zinc-900 dark:text-foreground">₹{fmt(user.margin_used)}</p>
              </div>
              <div className="rounded-lg bg-zinc-50 dark:bg-zinc-900/50 p-3 text-sm">
                <p className="text-zinc-500">Margin Available</p>
                <p className="font-mono font-bold text-zinc-900 dark:text-foreground">₹{fmt(user.margin_available)}</p>
              </div>
              <div className="rounded-lg bg-violet-50/70 dark:bg-violet-950/30 p-3 text-sm">
                <p className="text-violet-600 dark:text-violet-300">Bonus Wallet</p>
                <p className="font-mono font-bold text-zinc-900 dark:text-foreground">₹{fmt(user.bonus_wallet_balance)}</p>
              </div>
            </div>
            <AdminBalanceAdjustment
              user={user}
              token={token}
              onSaved={(updatedUser) => {
                setUser(updatedUser);
                setWallet(Object.fromEntries(WALLET_FIELDS.map((f) => {
                  const raw = fieldVal(updatedUser, f);
                  return [f.key, raw != null && raw !== "" ? String(raw) : ""];
                })));
              }}
            />
            <AdminBonusAdjustment
              user={user}
              token={token}
              onSaved={(updatedUser) => {
                setUser(updatedUser);
                setWallet(Object.fromEntries(WALLET_FIELDS.map((f) => {
                  const raw = fieldVal(updatedUser, f);
                  return [f.key, raw != null && raw !== "" ? String(raw) : ""];
                })));
              }}
            />
            <AdminMarginAdjustment
              user={user}
              token={token}
              onSaved={(updatedUser) => setUser(updatedUser)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              {WALLET_FIELDS.map((f) => (
                <label key={f.key} className="block text-sm">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">{f.label}</span>
                  {f.hint && <span className="ml-2 text-xs text-zinc-400">({f.hint})</span>}
                  <input
                    type="number"
                    min="0"
                    step={f.step}
                    value={wallet[f.key] ?? ""}
                    onChange={(e) => setWallet((p) => ({ ...p, [f.key]: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </label>
              ))}
            </div>
            <p className="text-xs text-zinc-500">
              Effective max open loss: {user.effectiveLossLimitPercent > 0 ? `${user.effectiveLossLimitPercent}% of wallet` : "Disabled"} ·
              Exit hold: {user.effectivePolicyExitHoldMinutes ?? "global"} min ·
              SL/TP hold: {user.effectivePolicySlTpHoldMinutes ?? "global"} min
            </p>
            <button onClick={saveWallet} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              <Save className="size-4" /> {saving ? "Saving…" : "Save Wallet & Policy"}
            </button>
          </div>
        )}

        {tab === "markets" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Market Access</h2>
            <p className="text-sm text-zinc-500">Turn entire markets on or off for this user.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {MARKET_CONTROLS.map((m) => (
                <label key={m.key} className="flex items-center gap-3 rounded-lg border border-zinc-200 dark:border-border px-4 py-3 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                  <input
                    type="checkbox"
                    checked={!!markets[m.key]}
                    onChange={(e) => setMarkets((p) => ({ ...p, [m.key]: e.target.checked }))}
                    className="size-4 rounded text-primary"
                  />
                  <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">{m.label}</span>
                </label>
              ))}
            </div>
            <button onClick={saveMarkets} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              <Save className="size-4" /> {saving ? "Saving…" : "Save Market Access"}
            </button>
          </div>
        )}

        {tab === "instruments" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Per-Instrument Control</h2>
            <p className="text-sm text-zinc-500">
              Block scripts or set a per-user max open lots override. Leave max empty to use the{" "}
              <Link href="/admin/instrument-lot-limits" className="font-semibold text-primary hover:underline">
                global default
              </Link>
              .
            </p>
            <div className="flex flex-wrap gap-2">
              {(enabledInstrumentMarkets || []).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveInstrumentMarket(m.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeInstrumentMarket === m.id
                      ? "bg-primary text-white"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  {m.label}
                  {m.blockedCount > 0 && <span className="ml-1 opacity-80">({m.blockedCount} off)</span>}
                  {m.limitedCount > 0 && <span className="ml-1 opacity-80">· {m.limitedCount} override{m.limitedCount === 1 ? "" : "s"}</span>}
                  {m.globalLimitedCount > 0 && <span className="ml-1 opacity-70">· {m.globalLimitedCount} global</span>}
                </button>
              ))}
            </div>
            {activeMarket && (
              <>
                {!activeMarket.segmentEnabled && (
                  <p className="text-sm text-amber-600 dark:text-amber-400">This market is disabled for the user. Enable it under Markets tab first.</p>
                )}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-zinc-400" />
                  <input
                    value={instrumentSearch}
                    onChange={(e) => setInstrumentSearch(e.target.value)}
                    placeholder={`Search ${activeMarket.label} instruments…`}
                    className="w-full rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900/80 py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
                  />
                </div>
                <div className="max-h-96 overflow-y-auto divide-y divide-zinc-100 dark:divide-border rounded-lg border border-zinc-200 dark:border-border">
                  {filteredInstruments.length === 0 ? (
                    <p className="p-4 text-sm text-zinc-400 text-center">No instruments</p>
                  ) : filteredInstruments.map((inst) => {
                    const blocked = blockedDraft[activeMarket.id]?.has(inst.id);
                    const maxLotsVal = lotLimitsDraft[activeMarket.id]?.[inst.id] ?? "";
                    const globalCap = inst.globalMaxLots;
                    const effectiveCap = maxLotsVal || (globalCap != null ? String(globalCap) : "");
                    const openLots = Number(inst.openLots) || 0;
                    return (
                      <div key={inst.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <div className="min-w-0 flex-1">
                          <p className={`text-sm font-medium ${blocked ? "text-zinc-400 line-through" : "text-zinc-900 dark:text-foreground"}`}>
                            {inst.name}
                          </p>
                          <p className="text-[10px] text-zinc-400">
                            Open: <span className="font-semibold tabular-nums">{openLots}</span> lots
                            {effectiveCap ? ` · effective cap ${effectiveCap}` : " · no cap"}
                            {globalCap != null && !maxLotsVal ? " (global)" : maxLotsVal ? " (override)" : ""}
                          </p>
                        </div>
                        <label className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-bold uppercase text-zinc-400 whitespace-nowrap">Override</span>
                          <input
                            type="number"
                            min="0.1"
                            step="0.1"
                            value={maxLotsVal}
                            onChange={(e) => setInstrumentLotLimit(activeMarket.id, inst.id, e.target.value)}
                            placeholder={globalCap != null ? String(globalCap) : "∞"}
                            className="w-16 rounded border border-zinc-200 bg-white px-2 py-1 text-xs tabular-nums dark:border-border dark:bg-zinc-900"
                          />
                        </label>
                        <label className="flex items-center gap-2 shrink-0 cursor-pointer">
                          <span className="text-[10px] font-bold uppercase text-zinc-400">{blocked ? "Blocked" : "Allowed"}</span>
                          <input
                            type="checkbox"
                            checked={!blocked}
                            onChange={() => toggleInstrument(activeMarket.id, inst.id)}
                            className="size-4 rounded text-primary"
                          />
                        </label>
                      </div>
                    );
                  })}
                </div>
                <button onClick={() => saveInstrumentMarket(activeMarket.id)} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                  <Save className="size-4" /> {saving ? "Saving…" : `Save ${activeMarket.label} Instruments`}
                </button>
              </>
            )}
          </div>
        )}

        {tab === "brokerage" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Brokerage by market</h2>
            <AdminBrokerageEditor userId={userId} token={token} />
          </div>
        )}

        {tab === "leverage" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Leverage by market</h2>
            <AdminLeverageEditor userId={userId} token={token} />
          </div>
        )}

        {tab === "positions" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Positions</h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {positionsLoaded
                    ? `${positions.length} ${positionsView}${positionsView === "open" ? " · live P&L updates every 4s" : ""}`
                    : "Loading on demand…"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex rounded-lg border border-zinc-200 dark:border-border p-0.5">
                  {["open", "closed"].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        setPositionsView(v);
                        setPositionsLoaded(false);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize ${
                        positionsView === v
                          ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                          : "text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400"
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                {positionsLoaded && positionsView === "open" && positions.length > 0 && (
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Total live P&L</p>
                    <p className={`font-mono text-sm font-bold tabular-nums ${livePositionsTotalPnl >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                      {livePositionsTotalPnl >= 0 ? "+" : ""}₹{fmt(livePositionsTotalPnl)}
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => loadPositions({ status: positionsView })}
                  disabled={positionsLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-border dark:text-zinc-300"
                >
                  <RefreshCw className={`size-3.5 ${positionsLoading ? "animate-spin" : ""}`} /> Refresh
                </button>
              </div>
            </div>
            {positionsError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{positionsError}</div>
            )}
            {positionsLoading && !positionsLoaded ? (
              <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>
            ) : positions.length === 0 && positionsLoaded ? (
              <p className="py-10 text-center text-sm text-zinc-400">No {positionsView} positions</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-border">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50/80 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/40 dark:border-border">
                      <th className="px-3 py-2.5">Market</th>
                      <th className="px-3 py-2.5">Instrument</th>
                      <th className="px-3 py-2.5">Side</th>
                      <th className="px-3 py-2.5">Qty</th>
                      <th className="px-3 py-2.5 text-right">Avg</th>
                      {positionsView === "open" ? (
                        <>
                          <th className="px-3 py-2.5 text-right">LTP</th>
                          <th className="px-3 py-2.5 text-right">Live P&L</th>
                        </>
                      ) : (
                        <th className="px-3 py-2.5">Closed</th>
                      )}
                      <th className="px-3 py-2.5 min-w-[120px]">SL / TP Status</th>
                      <th className="px-3 py-2.5 text-right">Margin</th>
                      <th className="px-3 py-2.5">Product</th>
                      <th className="px-3 py-2.5">Opened</th>
                      <th className="px-3 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {livePositions.map((p) => {
                      const pnl = p.pnl != null ? Number(p.pnl) : null;
                      return (
                        <tr key={`${p.assetClass}-${p.id}`} className="border-b border-zinc-100 dark:border-border">
                          <td className="px-3 py-2.5">
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                              {p.market || ASSET_LABELS[p.assetClass] || p.assetClass}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-zinc-900 dark:text-foreground">{p.displayName || "—"}</td>
                          <td className={`px-3 py-2.5 text-xs font-semibold ${p.side === "SELL" ? "text-red-600" : "text-emerald-700"}`}>
                            {p.side || "—"}
                          </td>
                          <td className="px-3 py-2.5 text-zinc-700 tabular-nums dark:text-zinc-300">
                            {p.quantity != null
                              ? Number(p.quantity).toLocaleString("en-IN", { maximumFractionDigits: 4 })
                              : "—"}
                            {p.lotSize && p.assetClass !== "stock" && p.assetClass !== "us_stock" ? (
                              <span className="text-zinc-400 text-xs"> × {p.lotSize}</span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">₹{fmt(p.avgPrice)}</td>
                          {positionsView === "open" ? (
                            <>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                                {p.ltp != null ? `₹${fmt(p.ltp)}` : "—"}
                              </td>
                              <td className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                                pnl == null ? "text-zinc-400" : pnl >= 0 ? "text-emerald-600" : "text-red-600"
                              }`}>
                                {pnl == null ? "—" : `${pnl >= 0 ? "+" : ""}₹${fmt(pnl)}`}
                              </td>
                            </>
                          ) : (
                            <td className="px-3 py-2.5 text-xs text-zinc-500 whitespace-nowrap">
                              {p.updatedAt ? new Date(p.updatedAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }) : "—"}
                            </td>
                          )}
                          <td className="px-3 py-2.5">
                            <SlTpCell
                              pendingGtt={p.pendingGtt}
                              slTpLabel={p.slTpLabel}
                              slTpEnabled={p.slTpEnabled}
                              slTpTypeLabel={p.slTpTypeLabel}
                              hasTp={p.hasTp}
                              hasSl={p.hasSl}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">₹{fmt(p.marginUsed)}</td>
                          <td className="px-3 py-2.5 text-xs capitalize text-zinc-600 dark:text-zinc-400">{p.productType || "—"}</td>
                          <td className="px-3 py-2.5 text-xs text-zinc-500 whitespace-nowrap">
                            {p.createdAt ? new Date(p.createdAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }) : "—"}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => openEditPosition(p)}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-border dark:text-zinc-300"
                            >
                              <Pencil className="size-3" /> Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "trades" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Trade History</h2>
                <p className="text-xs text-zinc-500">
                  {tradesLoaded ? `${trades.length} of ${tradesTotal} loaded · ${HISTORY_PAGE_SIZE} per chunk` : "Loading on demand…"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadTrades(1, { append: false })}
                disabled={tradesLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-600 dark:border-border dark:text-zinc-300"
              >
                <RefreshCw className={`size-3.5 ${tradesLoading ? "animate-spin" : ""}`} /> Refresh
              </button>
            </div>

            {tradesError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                {tradesError}
              </div>
            )}

            {tradesLoading && !trades.length ? (
              <div className="flex justify-center py-12">
                <Loader2 className="size-6 animate-spin text-primary" />
              </div>
            ) : trades.length === 0 && tradesLoaded ? (
              <p className="py-10 text-center text-sm text-zinc-400">No trades found for this user</p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-border">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-zinc-50 dark:border-border dark:bg-zinc-900/50">
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Instrument</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Side</th>
                        <th className="px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Qty</th>
                        <th className="px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Entry</th>
                        <th className="px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Exit</th>
                        <th className="px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-wide text-zinc-500">P&amp;L</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Closed by</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Status</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-border">
                      {trades.map((t) => (
                        <tr key={t.id} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-900/40">
                          <td className="px-3 py-2.5">
                            <p className="max-w-[180px] truncate font-medium text-zinc-900 dark:text-foreground" title={t.instrumentName}>
                              {t.instrumentName || "—"}
                            </p>
                            <p className="text-[11px] text-zinc-500">{SEGMENT_LABELS[t.segment] || t.segment}</p>
                          </td>
                          <td className="px-3 py-2.5 text-xs font-semibold uppercase text-zinc-700 dark:text-zinc-300">{t.side || "—"}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs text-zinc-700 dark:text-zinc-300">
                            {t.segment === "stock" ? `${t.quantity ?? "—"}` : (t.quantity ?? "—")}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs">{t.entryPrice != null ? fmt(t.entryPrice) : "—"}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs">{t.exitPrice != null ? fmt(t.exitPrice) : "—"}</td>
                          <td className={`px-3 py-2.5 text-right font-mono text-xs font-semibold ${
                            t.pnl == null ? "text-zinc-400" : Number(t.pnl) >= 0 ? "text-emerald-600" : "text-red-600"
                          }`}>
                            {t.pnl == null ? "—" : fmt(t.pnl)}
                          </td>
                          <td className="px-3 py-2.5">
                            <CloseReasonBadge
                              closeReason={t.closeReason}
                              closeReasonLabel={t.closeReasonLabel}
                              status={t.status}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                              t.status === "open" ? STATUS_STYLES.pending : t.status === "closed" ? STATUS_STYLES.completed : "bg-zinc-100 text-zinc-600"
                            }`}>
                              {t.status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-zinc-500 whitespace-nowrap">
                            {t.exitTime || t.logTime || t.entryTime
                              ? new Date(t.exitTime || t.logTime || t.entryTime).toLocaleString("en-IN", {
                                  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
                                })
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {tradesHasMore && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      disabled={tradesLoading}
                      onClick={() => loadTrades(tradesPage + 1, { append: true })}
                      className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
                    >
                      {tradesLoading ? <Loader2 className="size-4 animate-spin" /> : null}
                      Load more ({HISTORY_PAGE_SIZE})
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === "funding" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">Deposit / Withdraw History</h2>
                <p className="text-xs text-zinc-500">
                  {fundingLoaded ? `${funding.length} of ${fundingTotal} loaded · ${HISTORY_PAGE_SIZE} per chunk` : "Loading on demand…"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadFunding(1, { append: false })}
                disabled={fundingLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-600 dark:border-border dark:text-zinc-300"
              >
                <RefreshCw className={`size-3.5 ${fundingLoading ? "animate-spin" : ""}`} /> Refresh
              </button>
            </div>

            {fundingError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                {fundingError}
              </div>
            )}

            {fundingLoading && !funding.length ? (
              <div className="flex justify-center py-12">
                <Loader2 className="size-6 animate-spin text-primary" />
              </div>
            ) : funding.length === 0 && fundingLoaded ? (
              <p className="py-10 text-center text-sm text-zinc-400">No deposit or withdrawal requests</p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-border">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-zinc-50 dark:border-border dark:bg-zinc-900/50">
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Type</th>
                        <th className="px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Amount</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Status</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Reference</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Processed by</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Created</th>
                        <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Completed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-border">
                      {funding.map((row) => (
                        <tr key={row.id} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-900/40">
                          <td className="px-3 py-2.5">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              row.kind === "deposit"
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                            }`}>
                              {row.kind}
                            </span>
                          </td>
                          <td className={`px-3 py-2.5 text-right font-mono text-xs font-semibold ${
                            row.kind === "deposit" ? "text-emerald-600" : "text-amber-700"
                          }`}>
                            {row.kind === "deposit" ? "+" : "−"}₹{fmt(row.amount)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold capitalize ${STATUS_STYLES[row.status] || "bg-zinc-100 text-zinc-600"}`}>
                              {row.status}
                            </span>
                            {row.rejectionNote && (
                              <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-red-500" title={row.rejectionNote}>
                                {row.rejectionNote}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                            {row.displayRef || "—"}
                            {row.screenshotUrl && (
                              <a
                                href={row.screenshotUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-2 text-primary hover:underline"
                              >
                                Screenshot
                              </a>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-zinc-700 dark:text-zinc-300">
                            {row.completedByName ? (
                              <div>
                                <p className="font-medium">{row.completedByName}</p>
                                <ClientIdBadge clientId={row.completedByClientId} className="mt-0.5" />
                              </div>
                            ) : (
                              row.status === "pending" ? "—" : "Unknown"
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-zinc-500 whitespace-nowrap">
                            {row.createdAt
                              ? new Date(row.createdAt).toLocaleString("en-IN", {
                                  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
                                })
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-zinc-500 whitespace-nowrap">
                            {row.completedAt
                              ? new Date(row.completedAt).toLocaleString("en-IN", {
                                  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
                                })
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {fundingHasMore && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      disabled={fundingLoading}
                      onClick={() => loadFunding(fundingPage + 1, { append: true })}
                      className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
                    >
                      {fundingLoading ? <Loader2 className="size-4 animate-spin" /> : null}
                      Load more ({HISTORY_PAGE_SIZE})
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === "security" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground mb-3">Account Security</h2>
              {(user.signupState || user.signupCity || user.signupCountry) && (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-3">
                  Signup location:{" "}
                  <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                    {[user.signupCity, user.signupState, user.signupCountry].filter(Boolean).join(", ") || "—"}
                  </span>
                </p>
              )}
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-3">
                Effective device limit:{" "}
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {user.effectiveMaxConcurrentSessions === 0
                    ? "Unlimited"
                    : user.effectiveMaxConcurrentSessions ?? "—"}
                </span>
                {" "}(override in Wallet &amp; Policy tab)
              </p>
              <div className="flex flex-wrap gap-2">
                <button onClick={patchKyc} disabled={saving} className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-border px-4 py-2 text-sm font-semibold">
                  <BadgeCheck className="size-4" /> {user.kyc_status === 1 ? "Remove KYC" : "Verify KYC"}
                </button>
              </div>
            </div>

            {canManageCredentials && (
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-border dark:bg-card">
                <div className="mb-3 flex items-center gap-2">
                  <KeyRound className="size-5 text-primary" />
                  <h3 className="font-semibold text-zinc-900 dark:text-foreground">Password &amp; MPIN</h3>
                </div>
                <p className="mb-4 text-xs text-zinc-500 dark:text-zinc-400">
                  Admin can set a new login password or 4-digit app MPIN without the user&apos;s current credentials.
                  Resetting password closes all active sessions.
                </p>
                {credMessage ? (
                  <p className="mb-3 flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                    <Check className="size-4 shrink-0" /> {credMessage}
                  </p>
                ) : null}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-500">New login password</label>
                    <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={adminNewPassword}
                        onChange={(e) => setAdminNewPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-background px-3 py-2 text-sm dark:border-border"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={adminResetPassword}
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
                      >
                        {saving ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
                        Reset password
                      </button>
                    </div>
                  </div>
                  <div className="border-t border-zinc-100 pt-4 dark:border-border">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Lock className="size-4 text-zinc-500" />
                      <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                        App MPIN: {user.hasMpin ? "Enabled" : "Not set"}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={4}
                        value={adminNewMpin}
                        onChange={(e) => setAdminNewMpin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        placeholder="4-digit MPIN"
                        className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-background px-3 py-2 text-sm tracking-widest dark:border-border"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={adminSetMpin}
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                      >
                        {saving ? <Loader2 className="size-4 animate-spin" /> : null}
                        Set / replace MPIN
                      </button>
                      {user.hasMpin ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={adminClearMpin}
                          className="inline-flex shrink-0 items-center justify-center rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 dark:border-red-900"
                        >
                          Remove MPIN
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div>
              <h3 className="font-semibold text-zinc-800 dark:text-zinc-200 mb-2">IP Tracking</h3>
              {user.lastIp ? (
                <p className="font-mono text-sm text-zinc-600 dark:text-zinc-400 mb-3">Last IP: {user.lastIp} {user.lastIpAt && <span className="text-zinc-400">({new Date(user.lastIpAt).toLocaleString("en-IN")})</span>}</p>
              ) : (
                <p className="text-sm text-zinc-400 mb-3">No IP recorded yet</p>
              )}
              <div className="flex flex-wrap gap-2 mb-4">
                {user.ipFlagged && (
                  <>
                    <button onClick={() => patchIpFlag("clear_temp")} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-orange-50 dark:bg-orange-950/40 px-3 py-2 text-xs font-semibold text-orange-700 dark:text-orange-300"><Flag className="size-4" /> Clear temp</button>
                    <button onClick={() => patchIpFlag("clear_permanent")} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-violet-50 dark:bg-violet-950/40 px-3 py-2 text-xs font-semibold text-violet-700 dark:text-violet-300"><ShieldOff className="size-4" /> Clear forever</button>
                  </>
                )}
                {!user.ipFlagged && user.ipFlagExempt && (
                  <button onClick={() => patchIpFlag("revoke_exempt")} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-2 text-xs font-semibold"><ShieldOff className="size-4" /> Revoke IP exempt</button>
                )}
              </div>
              {ipPeers.length > 1 && (
                <div className="rounded-lg border border-zinc-200 dark:border-border divide-y divide-zinc-100 dark:divide-border">
                  <p className="px-4 py-2 text-xs font-bold uppercase text-zinc-500">Accounts on same IP ({ipPeers.length})</p>
                  {ipPeers.map((p) => (
                    <div key={p.id} className="px-4 py-2 flex items-center justify-between text-sm">
                      <span>{p.name} <span className="text-zinc-400">({p.email || p.phone})</span></span>
                      {p.id !== user.id && (
                        <Link href={`/admin/users/${p.id}`} className="text-primary text-xs font-semibold hover:underline">Manage</Link>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {canUseDestructiveActions && (
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900 dark:bg-red-950/20">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600" />
                  <div className="flex-1">
                    <h3 className="font-bold text-red-800 dark:text-red-300">Permanently delete account</h3>
                    <p className="mt-1 text-xs text-red-700/80 dark:text-red-300/70">
                      Admins with Users access. Requires the destructive-action password (Settings → Security), plus typing DELETE ACCOUNT.
                      Removes the client/distributor, trades, wallet history, deposits, KYC, chat, and all related records.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setDestructiveAction("clear")}
                        className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                      >
                        <History className="size-4" /> Clear past trading records
                      </button>
                      <button
                        type="button"
                        onClick={() => setDestructiveAction("delete")}
                        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white"
                      >
                        <Trash2 className="size-4" /> Permanently delete account
                      </button>
                    </div>
                    <p className="mt-3 text-[11px] text-zinc-500">
                      Prefer Suspend / Stop for temporary blocks. Permanent deletion removes the client and database records and cannot be undone.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {statusHistory.length > 0 && (
              <div className="rounded-xl border border-zinc-200 bg-card p-4 dark:border-border">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-foreground">Account status history</h3>
                <p className="mt-0.5 text-xs text-zinc-500">Tracked admin Approve / Reject / Suspend changes</p>
                <div className="mt-3 divide-y divide-zinc-100 dark:divide-border">
                  {statusHistory.map((ev) => (
                    <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                          {statusLabel(ev.fromStatus) || "—"} → {statusLabel(ev.toStatus)}
                        </span>
                        {ev.actorName ? (
                          <span className="ml-2 text-zinc-500">by {ev.actorName}</span>
                        ) : null}
                        {ev.note ? <p className="mt-0.5 text-zinc-400">{ev.note}</p> : null}
                      </div>
                      <span className="tabular-nums text-zinc-400">
                        {ev.createdAt ? new Date(ev.createdAt).toLocaleString("en-IN") : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <AccountStatusConfirmModal
        open={!!statusConfirm}
        user={user}
        nextStatus={statusConfirm}
        loading={saving}
        onCancel={() => setStatusConfirm(null)}
        onConfirm={() => statusConfirm && patchStatus(statusConfirm)}
      />

      {destructiveAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-2xl dark:border-red-900 dark:bg-zinc-950">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-red-700 dark:text-red-300">
                  {destructiveAction === "delete" ? "Permanently delete account" : "Clear past trading records"}
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  Target: <span className="font-semibold text-zinc-800 dark:text-zinc-200">{user.name}</span> (ID #{user.id})
                </p>
              </div>
              <button type="button" onClick={closeDestructiveModal} disabled={destructiveLoading} className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <X className="size-5" />
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
              {destructiveAction === "delete"
                ? "This permanently removes the account plus all trading, funding, KYC, referrals, chat, and audit data tied to this user. It cannot be undone."
                : "Closed positions, completed/cancelled orders and past trade activity will be removed. Open positions and pending orders are preserved."}
            </div>

            <label className="mt-4 block text-xs font-semibold text-zinc-500">
              Destructive-action password
              <input
                type="password"
                autoComplete="off"
                value={destructivePassword}
                onChange={(e) => setDestructivePassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-red-500 dark:border-border dark:bg-zinc-900"
              />
            </label>
            <label className="mt-3 block text-xs font-semibold text-zinc-500">
              Type <span className="font-mono text-red-600">{destructiveAction === "delete" ? "DELETE ACCOUNT" : "CLEAR TRADING HISTORY"}</span>
              <input
                value={destructivePhrase}
                onChange={(e) => setDestructivePhrase(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 font-mono text-sm outline-none focus:border-red-500 dark:border-border dark:bg-zinc-900"
              />
            </label>
            {destructiveError && <p className="mt-3 text-sm text-red-600">{destructiveError}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={closeDestructiveModal} disabled={destructiveLoading} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-semibold dark:border-border">
                Cancel
              </button>
              <button
                type="button"
                onClick={runDestructiveAction}
                disabled={
                  destructiveLoading
                  || !destructivePassword
                  || destructivePhrase !== (destructiveAction === "delete" ? "DELETE ACCOUNT" : "CLEAR TRADING HISTORY")
                }
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {destructiveLoading ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                {destructiveAction === "delete" ? "Delete account permanently" : "Clear trading records"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editPosition?.panelKind === "option" && (
        <OptionEditModal
          position={editPosition}
          onClose={() => setEditPosition(null)}
          onSaved={() => loadPositions({ status: positionsView })}
        />
      )}
      {editPosition?.panelKind === "stock" && (
        <StockEditModal
          position={editPosition}
          onClose={() => setEditPosition(null)}
          onSaved={() => loadPositions({ status: positionsView })}
        />
      )}
      {(editPosition?.panelKind === "crypto"
        || editPosition?.panelKind === "international"
        || editPosition?.panelKind === "us_stock") && (
        <MarketEditModal
          position={editPosition}
          config={marketConfigFor(editPosition)}
          onClose={() => setEditPosition(null)}
          onSaved={() => loadPositions({ status: positionsView })}
        />
      )}
    </div>
  );
}
