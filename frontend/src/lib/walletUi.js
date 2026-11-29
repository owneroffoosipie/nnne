export const QUICK_AMOUNTS = [500, 1000, 2000, 5000, 10000];

export const WALLET_CARD =
  "rounded-2xl bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)] ring-1 ring-zinc-100 dark:bg-[var(--dash-surface)] dark:ring-zinc-800";
export const BTN_PRIMARY =
  "inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-[0_6px_20px_hsl(340_72%_40%/0.35)] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none";
export const BTN_SECONDARY =
  "inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-zinc-200 bg-white py-3 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200";
export const INPUT_CLASS =
  "w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

export function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return Number.isNaN(num) ? "—" : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtUsdt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return Number.isFinite(num) ? num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 6 }) : "—";
}

export function resolveDepositMethods(paymentDetails) {
  const upiAccounts = paymentDetails?.upiAccounts?.length
    ? paymentDetails.upiAccounts
    : paymentDetails?.upiId
      ? [{ id: "legacy-upi", label: "UPI", upiId: paymentDetails.upiId, qrUrl: paymentDetails.paymentQrUrl || "" }]
      : [];
  const bankAccounts = paymentDetails?.bankAccounts?.length
    ? paymentDetails.bankAccounts
    : paymentDetails?.bankAccountNumber || paymentDetails?.bankIfsc
      ? [{
          id: "legacy-bank",
          label: "Bank account",
          accountName: paymentDetails.bankAccountName || "",
          accountNumber: paymentDetails.bankAccountNumber || "",
          ifsc: paymentDetails.bankIfsc || "",
          bankName: paymentDetails.bankName || "",
          branch: paymentDetails.bankBranch || "",
        }]
      : [];
  const usdt = paymentDetails?.usdt?.enabled ? paymentDetails.usdt : null;
  return { upiAccounts, bankAccounts, usdt };
}

export function formatAmountDisplay(raw) {
  if (!raw) return "0";
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return "0";
  return num.toLocaleString("en-IN");
}
