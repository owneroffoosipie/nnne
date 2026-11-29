"use client";

/** Current logged-in user id from localStorage (dashboard / unified login). */
export function getAuthUserId() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("user") || localStorage.getItem("distributor_user");
    if (!raw) return null;
    const u = JSON.parse(raw);
    return u?.id ?? null;
  } catch {
    return null;
  }
}

export function getAuthToken() {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("token") || localStorage.getItem("distributor_token") || "";
}
