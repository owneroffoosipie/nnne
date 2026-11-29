/** Shared account-status labels for admin + auth UX. */

export const ACCOUNT_STATUSES = ["pending", "approved", "rejected", "suspended"];

export const STATUS_LABELS = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

export const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  approved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  rejected: "bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-300",
  suspended: "bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300",
};

export function statusLabel(status) {
  return STATUS_LABELS[status] || status || "—";
}

export function loginBlockedMessage(status) {
  if (status === "pending") {
    return "Your account is pending admin approval. You can sign in after an admin approves it.";
  }
  if (status === "rejected") {
    return "Your account was rejected by an admin. Contact support if you believe this is a mistake.";
  }
  if (status === "suspended") {
    return "Your account has been suspended. Contact support for help.";
  }
  return "Your account is not approved for login.";
}
