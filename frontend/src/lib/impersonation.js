/**
 * Super-admin "login as user" session helpers.
 * Backup lives in sessionStorage so a normal tab close drops the restore path,
 * while localStorage holds the active (impersonated) session.
 */

const BACKUP_KEY = "impersonation_backup";
const FLAG_KEY = "impersonation_active";

export function isImpersonating() {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(FLAG_KEY) === "1" && !!sessionStorage.getItem(BACKUP_KEY);
}

export function getImpersonationMeta() {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    const backup = JSON.parse(raw);
    const user = JSON.parse(localStorage.getItem("user") || "null");
    return {
      targetUser: user,
      adminUser: backup.user || null,
      targetUserId: user?.id ?? null,
    };
  } catch {
    return null;
  }
}

/** Start impersonation: stash admin session, switch to target token/user, navigate. */
export function startImpersonation({ token, user }, { redirectTo = "/dashboard" } = {}) {
  if (typeof window === "undefined" || !token || !user) return;
  const adminToken = localStorage.getItem("token");
  const adminUserRaw = localStorage.getItem("user");
  if (!adminToken || !adminUserRaw) {
    throw new Error("Admin session missing");
  }
  let adminUser;
  try {
    adminUser = JSON.parse(adminUserRaw);
  } catch {
    throw new Error("Invalid admin session");
  }
  if (adminUser.role !== "super_admin") {
    throw new Error("Only super admin can login as a user");
  }

  sessionStorage.setItem(
    BACKUP_KEY,
    JSON.stringify({
      token: adminToken,
      user: adminUser,
      targetUserId: user.id,
      startedAt: Date.now(),
    })
  );
  sessionStorage.setItem(FLAG_KEY, "1");

  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));
  // Avoid leaving distributor panel keys pointing at the admin
  localStorage.removeItem("distributor_token");
  localStorage.removeItem("distributor_user");

  window.location.href = redirectTo;
}

/** Restore super-admin session and return to admin users page. */
export function exitImpersonation() {
  if (typeof window === "undefined") return;
  const raw = sessionStorage.getItem(BACKUP_KEY);
  let targetUserId = null;
  if (raw) {
    try {
      const backup = JSON.parse(raw);
      targetUserId = backup.targetUserId;
      if (backup.token) localStorage.setItem("token", backup.token);
      if (backup.user) localStorage.setItem("user", JSON.stringify(backup.user));
    } catch {
      /* ignore */
    }
  }
  sessionStorage.removeItem(BACKUP_KEY);
  sessionStorage.removeItem(FLAG_KEY);
  localStorage.removeItem("distributor_token");
  localStorage.removeItem("distributor_user");

  const dest = targetUserId ? `/admin/users/${targetUserId}` : "/admin/users";
  window.location.href = dest;
}

export function clearImpersonationBackup() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(BACKUP_KEY);
  sessionStorage.removeItem(FLAG_KEY);
}
