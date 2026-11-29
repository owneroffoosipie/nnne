"use client";

import { useEffect, useState, useRef, useCallback, Fragment } from "react";
import {
  Mail, Send, Trash2, Globe, Users, User, Bell, Loader2, Search, X, MessageSquare,
  Upload, ImageIcon, Bug, CheckCircle2, XCircle, AlertTriangle, Plus, History,
  Smartphone, CheckSquare, Square, RotateCcw, Copy, MessageCircle, DollarSign, ArrowDownToLine,
  ChevronDown, ChevronUp,
} from "lucide-react";
import { Toast, useToast } from "@/components/Toast";
import { getClientApiBase } from "@/lib/apiBase";
import { getImageUrl } from "@/lib/imageUrl";
import NotificationSettingsCard from "@/components/NotificationSettingsCard";

const API_URL = getClientApiBase();

function explainPushError(code, message) {
  if (code === "messaging/registration-token-not-registered") {
    return "Old/expired device token — user should re-enable notifications in Profile → Settings.";
  }
  if (code === "messaging/invalid-registration-token") {
    return "Invalid device token — user must enable notifications again.";
  }
  return message || code || "Unknown error";
}

function TargetBadge({ n }) {
  if (n.target_type === "all") {
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
        <Globe className="size-2.5" /> All Users
      </span>
    );
  }
  if (n.target_type === "group") {
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 flex items-center gap-1 uppercase">
        <Users className="size-2.5" /> {n.target_group}
      </span>
    );
  }
  if (n.target_type === "user") {
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center gap-1 truncate max-w-[150px]">
        <User className="size-2.5" /> {n.target_user_name || `ID: ${n.target_user_id}`}
      </span>
    );
  }
  if (n.target_type === "users") {
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 flex items-center gap-1">
        <Users className="size-2.5" /> {n.recipient_count || 0} users
      </span>
    );
  }
  return null;
}

function SendNotificationModal({
  open,
  onClose,
  token,
  initialTargetType = "all",
  initialSelectedUsers = [],
  initialDraft = null,
  modalTitle = "Send Notification",
  onSuccess,
  showToast,
}) {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetType, setTargetType] = useState(initialTargetType);
  const [targetGroup, setTargetGroup] = useState("user");
  const [targetUser, setTargetUser] = useState(null);
  const [selectedUsers, setSelectedUsers] = useState(initialSelectedUsers);
  const [enablePopup, setEnablePopup] = useState(false);
  const [sendPush, setSendPush] = useState(true);
  const [imageUrl, setImageUrl] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sending, setSending] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const fileInputRef = useRef(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    if (open) {
      if (initialDraft) {
        setTitle(initialDraft.title || "");
        setMessage(initialDraft.message || "");
        setTargetType(initialDraft.targetType || initialTargetType);
        setTargetGroup(initialDraft.targetGroup || "user");
        setTargetUser(initialDraft.targetUser || null);
        setSelectedUsers(initialDraft.selectedUsers || initialSelectedUsers);
        setEnablePopup(!!initialDraft.enablePopup);
        setSendPush(initialDraft.sendPush !== false);
        setImageUrl(initialDraft.imageUrl || "");
      } else {
        setTargetType(initialTargetType);
        setSelectedUsers(initialSelectedUsers);
        setTargetUser(null);
        setTitle("");
        setMessage("");
        setEnablePopup(false);
        setSendPush(true);
        setImageUrl("");
      }
      setSearchQuery("");
    }
  }, [open, initialDraft, initialTargetType, initialSelectedUsers]);

  useEffect(() => {
    if (!token || (targetType !== "user" && targetType !== "users") || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const delay = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await fetch(
          `${API_URL}/api/admin/users?search=${encodeURIComponent(searchQuery)}&limit=10`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.users || []);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setSearchingUsers(false);
      }
    }, 400);
    return () => clearTimeout(delay);
  }, [searchQuery, targetType, token]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const resetForm = () => {
    setTitle("");
    setMessage("");
    setTargetType("all");
    setTargetUser(null);
    setSelectedUsers([]);
    setSearchQuery("");
    setEnablePopup(false);
    setSendPush(true);
    setImageUrl("");
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setImageUrl(data.url);
        showToast("success", "Image uploaded successfully!");
      } else {
        showToast("error", data.error || "Failed to upload image");
      }
    } catch {
      showToast("error", "Network error uploading image");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      showToast("error", "Title and Message are required");
      return;
    }
    if (targetType === "user" && !targetUser) {
      showToast("error", "Please select a target user");
      return;
    }
    if (targetType === "users" && !selectedUsers.length) {
      showToast("error", "Please select at least one user");
      return;
    }
    if (targetType === "users" && !selectedUsers.length) {
      showToast("error", "Please select at least one user");
      return;
    }

    setSending(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          target_type: targetType,
          target_group: targetType === "group" ? targetGroup : null,
          target_user_id: targetType === "user" ? targetUser.id : null,
          target_user_ids: targetType === "users" ? selectedUsers.map((u) => u.id) : null,
          enable_popup: enablePopup,
          send_push: sendPush,
          image_url: imageUrl || null,
        }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        let msg = "Notification sent successfully.";
        if (sendPush) {
          if (result.push?.skipped && result.push?.reason === "fcm_not_configured") {
            msg += " Push failed — FCM not configured.";
          } else if (result.push?.skipped && result.push?.reason === "no_tokens") {
            msg += " Push skipped — no registered devices.";
          } else if (result.push?.sent > 0) {
            msg += ` Push delivered to ${result.push.sent} device(s).`;
          } else if (result.push?.failed > 0) {
            msg += ` Push failed for ${result.push.failed} device(s).`;
          }
        }
        showToast("success", msg);
        resetForm();
        onClose();
        onSuccess?.(result);
      } else {
        showToast("error", result.error || "Failed to send notification");
      }
    } catch {
      showToast("error", "Network error sending notification");
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-border bg-card shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-100 dark:border-border bg-card px-5 py-4">
          <div className="flex items-center gap-2">
            <Send className="size-5 text-primary" />
            <h2 className="text-lg font-bold text-zinc-900 dark:text-foreground">{modalTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="size-5" />
          </button>
        </div>

        <form onSubmit={handleSend} className="p-5 space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. System Maintenance, Market Update"
              className="w-full rounded-xl border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              maxLength={100}
              required
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Message</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your message here..."
              className="w-full min-h-[100px] rounded-xl border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Image (optional)</label>
            {imageUrl ? (
              <div className="relative border border-zinc-200 dark:border-border rounded-xl p-2 bg-zinc-50 dark:bg-zinc-900/50 flex items-center gap-3">
                <img src={getImageUrl(imageUrl)} alt="" className="size-14 object-cover rounded-lg border" />
                <p className="flex-1 text-xs text-zinc-500 truncate">{imageUrl.split("/").pop()}</p>
                <button type="button" onClick={() => setImageUrl("")} className="p-1 text-zinc-400 hover:text-red-500">
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-2 border-2 border-dashed border-zinc-200 dark:border-border rounded-xl p-3 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
              >
                {uploadingImage ? (
                  <Loader2 className="size-4 animate-spin text-zinc-500" />
                ) : (
                  <>
                    <Upload className="size-4 text-zinc-400" />
                    <span className="text-xs text-zinc-500">Upload image</span>
                  </>
                )}
                <input type="file" ref={fileInputRef} onChange={handleImageUpload} accept="image/*" className="hidden" />
              </div>
            )}
          </div>

          {initialSelectedUsers.length === 0 && (
            <>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Target audience</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "all", label: "All Users", icon: Globe },
                    { id: "group", label: "Role Group", icon: Users },
                    { id: "user", label: "Single User", icon: User },
                    { id: "users", label: "Selected Users", icon: Users },
                  ].map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setTargetType(id);
                        setTargetUser(null);
                        if (id !== "users") setSelectedUsers([]);
                      }}
                      className={`flex items-center justify-center gap-1.5 p-2.5 rounded-xl border text-xs font-semibold transition-all ${
                        targetType === id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-zinc-200 dark:border-border hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600"
                      }`}
                    >
                      <Icon className="size-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {targetType === "group" && (
                <select
                  value={targetGroup}
                  onChange={(e) => setTargetGroup(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900 px-3 py-2.5 text-sm"
                >
                  <option value="user">Standard Users</option>
                  <option value="distributor">Distributors</option>
                  <option value="sales">Sales Agents</option>
                  <option value="rm">Relationship Managers</option>
                  <option value="admin">Administrators</option>
                </select>
              )}

              {targetType === "user" && (
                <div className="relative" ref={dropdownRef}>
                  {targetUser ? (
                    <div className="flex items-center justify-between p-3 rounded-xl border border-primary/30 bg-primary/5 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{targetUser.name}</p>
                        <p className="text-xs text-zinc-400 truncate">{targetUser.clientId || targetUser.email}</p>
                      </div>
                      <button type="button" onClick={() => { setTargetUser(null); setSearchQuery(""); }}>
                        <X className="size-4" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => { setSearchQuery(e.target.value); setShowDropdown(true); }}
                        onFocus={() => setShowDropdown(true)}
                        placeholder="Search user..."
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900 text-sm"
                      />
                      <Search className="absolute left-3 top-3 text-zinc-400 size-4" />
                      {showDropdown && searchQuery.trim() && (
                        <div className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-card border rounded-xl shadow-xl z-50 py-1">
                          {searchResults.map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => { setTargetUser(u); setShowDropdown(false); }}
                              className="w-full text-left px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm"
                            >
                              {u.name} — {u.clientId || u.email}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {targetType === "users" && (
                <div className="space-y-2 relative" ref={dropdownRef}>
                  {selectedUsers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedUsers.map((u) => (
                        <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                          {u.name}
                          <button type="button" onClick={() => setSelectedUsers((p) => p.filter((x) => x.id !== u.id))}>
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => { setSearchQuery(e.target.value); setShowDropdown(true); }}
                    onFocus={() => setShowDropdown(true)}
                    placeholder="Search and add users..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900 text-sm"
                  />
                  <Search className="absolute left-3 bottom-3 text-zinc-400 size-4" />
                  {showDropdown && searchQuery.trim() && (
                    <div className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-card border rounded-xl shadow-xl z-50 py-1">
                      {searchResults.map((u) => {
                        const added = selectedUsers.some((s) => s.id === u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            disabled={added}
                            onClick={() => {
                              if (!added) setSelectedUsers((p) => [...p, u]);
                              setSearchQuery("");
                              setShowDropdown(false);
                            }}
                            className={`w-full text-left px-4 py-2 text-sm ${added ? "opacity-50" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}
                          >
                            {u.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {initialSelectedUsers.length > 0 && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/60 dark:border-violet-900/40 dark:bg-violet-950/20 p-3">
              <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
                Sending to {selectedUsers.length} selected user{selectedUsers.length !== 1 ? "s" : ""}
              </p>
              <p className="text-[11px] text-violet-600 dark:text-violet-300 mt-1 truncate">
                {selectedUsers.map((u) => u.name).join(", ")}
              </p>
            </div>
          )}

          <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border">
            <div className="flex items-center gap-2">
              <Bell className="size-4 text-amber-500" />
              <span className="text-xs font-semibold">Pop-up alert on next visit</span>
            </div>
            <input type="checkbox" checked={enablePopup} onChange={(e) => setEnablePopup(e.target.checked)} className="size-4 accent-primary" />
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border">
            <div className="flex items-center gap-2">
              <Send className="size-4 text-primary" />
              <span className="text-xs font-semibold">Push notification (FCM)</span>
            </div>
            <input type="checkbox" checked={sendPush} onChange={(e) => setSendPush(e.target.checked)} className="size-4 accent-primary" />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-zinc-200 dark:border-border text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || uploadingImage}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-primary text-white text-sm font-bold disabled:opacity-60"
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {sending ? "Sending…" : "Send"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminNotificationsPage() {
  const { toast, showToast, clearToast } = useToast();
  const [token, setToken] = useState("");
  const [activeTab, setActiveTab] = useState("history");

  const [notifications, setNotifications] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const [pushDebug, setPushDebug] = useState(null);
  const [lastSendDebug, setLastSendDebug] = useState(null);

  const [showSendModal, setShowSendModal] = useState(false);
  const [modalUsers, setModalUsers] = useState([]);
  const [modalDraft, setModalDraft] = useState(null);
  const [modalTitle, setModalTitle] = useState("Send Notification");
  const [selectedNotifIds, setSelectedNotifIds] = useState([]);
  const [resendingId, setResendingId] = useState(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [expandedNotifId, setExpandedNotifId] = useState(null);
  const [pushLogsByNotifId, setPushLogsByNotifId] = useState({});
  const [loadingPushLogsId, setLoadingPushLogsId] = useState(null);

  const [pushUsers, setPushUsers] = useState([]);
  const [pushUsersTotal, setPushUsersTotal] = useState(0);
  const [pushUsersPage, setPushUsersPage] = useState(1);
  const [pushUsersFilter, setPushUsersFilter] = useState("all");
  const [pushUsersSearch, setPushUsersSearch] = useState("");
  const [loadingPushUsers, setLoadingPushUsers] = useState(false);
  const [selectedPushUsers, setSelectedPushUsers] = useState([]);
  const [adminPush, setAdminPush] = useState({ chat: false, deposits: false, withdrawals: false });
  const [savingAdminPush, setSavingAdminPush] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setToken(localStorage.getItem("token") || "");
    }
  }, []);

  const fetchPushDebug = useCallback(async (authToken) => {
    if (!authToken) return;
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications/push-debug`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPushDebug(data);
        if (data.adminPush) setAdminPush(data.adminPush);
      }
    } catch {}
  }, []);

  const fetchHistory = useCallback(async (authToken) => {
    if (!authToken) return;
    setLoadingHistory(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) setNotifications(await res.json());
      else showToast("error", "Failed to load notification history");
    } catch {
      showToast("error", "Network error loading history");
    } finally {
      setLoadingHistory(false);
    }
  }, [showToast]);

  const toggleExpandNotif = async (notifId) => {
    if (expandedNotifId === notifId) {
      setExpandedNotifId(null);
      return;
    }
    setExpandedNotifId(notifId);
    if (pushLogsByNotifId[notifId]) return;
    setLoadingPushLogsId(notifId);
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications/${notifId}/push-logs`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const logs = await res.json();
        setPushLogsByNotifId((prev) => ({ ...prev, [notifId]: logs }));
      } else {
        showToast("error", "Failed to load push logs");
      }
    } catch {
      showToast("error", "Network error loading push logs");
    } finally {
      setLoadingPushLogsId(null);
    }
  };

  const fetchPushUsers = useCallback(async (authToken) => {
    if (!authToken) return;
    setLoadingPushUsers(true);
    try {
      const params = new URLSearchParams({
        page: String(pushUsersPage),
        limit: "50",
        push: pushUsersFilter,
      });
      if (pushUsersSearch.trim()) params.set("search", pushUsersSearch.trim());
      const res = await fetch(`${API_URL}/api/admin/notifications/push-users?${params}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPushUsers(data.users || []);
        setPushUsersTotal(data.total || 0);
      }
    } catch {
      showToast("error", "Failed to load push users");
    } finally {
      setLoadingPushUsers(false);
    }
  }, [pushUsersPage, pushUsersFilter, pushUsersSearch, showToast]);

  useEffect(() => {
    if (token) {
      fetchHistory(token);
      fetchPushDebug(token);
    }
  }, [token, fetchHistory, fetchPushDebug]);

  // Push Users tab: load + debounced search
  useEffect(() => {
    if (!token || activeTab !== "users") return;
    const delay = setTimeout(() => fetchPushUsers(token), 300);
    return () => clearTimeout(delay);
  }, [pushUsersSearch, pushUsersFilter, pushUsersPage, token, activeTab, fetchPushUsers]);

  useEffect(() => {
    if (pushDebug && !pushDebug.debugEnabled && activeTab === "debug") {
      setActiveTab("history");
    }
  }, [pushDebug, activeTab]);

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this notification?")) return;
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        showToast("success", "Notification deleted");
        setSelectedNotifIds((prev) => prev.filter((x) => x !== id));
        fetchHistory(token);
      } else {
        showToast("error", "Failed to delete");
      }
    } catch {
      showToast("error", "Network error");
    }
  };

  const handleBulkDelete = async () => {
    if (!selectedNotifIds.length) return;
    if (!window.confirm(`Delete ${selectedNotifIds.length} notification(s)?`)) return;
    setBulkDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications/bulk-delete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ids: selectedNotifIds }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", `Deleted ${data.deleted || selectedNotifIds.length} notification(s)`);
        setSelectedNotifIds([]);
        fetchHistory(token);
      } else {
        showToast("error", data.error || "Bulk delete failed");
      }
    } catch {
      showToast("error", "Network error");
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleQuickResend = async (n) => {
    if (!window.confirm(`Resend "${n.title}" to the same audience?`)) return;
    setResendingId(n.id);
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications/${n.id}/resend`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      const result = await res.json();
      if (res.ok && result.success) {
        let msg = "Notification resent.";
        if (result.push?.sent > 0) msg += ` Push sent to ${result.push.sent} device(s).`;
        showToast("success", msg);
        handleSendSuccess(result);
      } else {
        showToast("error", result.error || "Resend failed");
      }
    } catch {
      showToast("error", "Network error");
    } finally {
      setResendingId(null);
    }
  };

  const openResendModal = async (n) => {
    try {
      const res = await fetch(`${API_URL}/api/admin/notifications/${n.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        showToast("error", "Failed to load notification");
        return;
      }
      const data = await res.json();
      const notif = data.notification;
      const recipients = data.recipients || [];
      let targetType = notif.target_type;
      let targetUser = null;
      let selectedUsers = [];

      if (targetType === "user" && notif.target_user_id) {
        targetUser = {
          id: notif.target_user_id,
          name: notif.target_user_name,
          clientId: notif.target_user_client_id,
          email: notif.target_user_email,
        };
      } else if (targetType === "users") {
        selectedUsers = recipients.map((u) => ({
          id: u.id,
          name: u.name,
          clientId: u.client_id,
          email: u.email,
        }));
      }

      setModalDraft({
        title: notif.title,
        message: notif.message,
        imageUrl: notif.image_url || "",
        targetType,
        targetGroup: notif.target_group || "user",
        targetUser,
        selectedUsers,
        enablePopup: notif.enable_popup === 1,
        sendPush: notif.send_push === 1,
      });
      setModalUsers(selectedUsers);
      setModalTitle("Resend notification");
      setShowSendModal(true);
    } catch {
      showToast("error", "Network error");
    }
  };

  const toggleNotifSelect = (id) => {
    setSelectedNotifIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAllNotifications = () => {
    if (selectedNotifIds.length === notifications.length) {
      setSelectedNotifIds([]);
    } else {
      setSelectedNotifIds(notifications.map((n) => n.id));
    }
  };

  const openSendModal = (users = []) => {
    setModalDraft(null);
    setModalUsers(users);
    setModalTitle("Send Notification");
    setShowSendModal(true);
  };

  const handleSendSuccess = (result) => {
    setLastSendDebug(result.debug || result.push || null);
    fetchPushDebug(token);
    fetchHistory(token);
    if (activeTab === "users") {
      setSelectedPushUsers([]);
      fetchPushUsers(token);
    }
  };

  const togglePushUser = (user) => {
    setSelectedPushUsers((prev) => {
      const exists = prev.some((u) => u.id === user.id);
      if (exists) return prev.filter((u) => u.id !== user.id);
      return [...prev, user];
    });
  };

  const toggleAllOnPage = () => {
    const allSelected = pushUsers.every((u) => selectedPushUsers.some((s) => s.id === u.id));
    if (allSelected) {
      const pageIds = new Set(pushUsers.map((u) => u.id));
      setSelectedPushUsers((prev) => prev.filter((u) => !pageIds.has(u.id)));
    } else {
      const merged = [...selectedPushUsers];
      pushUsers.forEach((u) => {
        if (!merged.some((m) => m.id === u.id)) merged.push(u);
      });
      setSelectedPushUsers(merged);
    }
  };

  const ADMIN_PUSH_SETTING_KEYS = {
    chat: 'admin_push_chat_enabled',
    deposits: 'admin_push_deposit_enabled',
    withdrawals: 'admin_push_withdrawal_enabled',
  };

  const toggleAdminPush = async (toggleKey) => {
    if (!token || savingAdminPush) return;
    const settingKey = ADMIN_PUSH_SETTING_KEYS[toggleKey];
    if (!settingKey) return;
    const next = !adminPush[toggleKey];
    setAdminPush((p) => ({ ...p, [toggleKey]: next }));
    setSavingAdminPush(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/settings`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ [settingKey]: next ? "1" : "0" }),
      });
      if (!res.ok) {
        setAdminPush((p) => ({ ...p, [toggleKey]: !next }));
        showToast("error", "Failed to save admin alert setting");
      }
    } catch {
      setAdminPush((p) => ({ ...p, [toggleKey]: !next }));
      showToast("error", "Network error");
    } finally {
      setSavingAdminPush(false);
    }
  };

  const debugEnabled = pushDebug?.debugEnabled === true;
  const tabs = [
    { id: "history", label: "Sent", icon: History },
    { id: "users", label: "Push Users", icon: Smartphone },
    ...(debugEnabled ? [{ id: "debug", label: "Debug", icon: Bug }] : []),
  ];

  const adminAlertToggles = [
    { key: "chat", label: "Chat", icon: MessageCircle },
    { key: "deposits", label: "Deposits", icon: DollarSign },
    { key: "withdrawals", label: "Withdrawals", icon: ArrowDownToLine },
  ];

  return (
    <div className="mx-auto max-w-6xl p-3 sm:p-4 space-y-3">
      <Toast msg={toast} onClear={clearToast} />

      <SendNotificationModal
        open={showSendModal}
        onClose={() => { setShowSendModal(false); setModalUsers([]); setModalDraft(null); }}
        token={token}
        initialTargetType={modalDraft?.targetType || (modalUsers.length ? "users" : "all")}
        initialSelectedUsers={modalUsers}
        initialDraft={modalDraft}
        modalTitle={modalTitle}
        onSuccess={handleSendSuccess}
        showToast={showToast}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-zinc-200 dark:border-border bg-card px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Mail className="size-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight">Notifications</h1>
            <p className="text-xs text-zinc-500 truncate">Broadcasts, push users & admin alerts</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openSendModal()}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold shrink-0"
        >
          <Plus className="size-3.5" />
          Send
        </button>
      </div>

      {/* Admin device push + event alerts */}
      <div className="rounded-xl border border-zinc-200 dark:border-border bg-card p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-zinc-700 dark:text-zinc-200">Admin alert push</p>
            <p className="text-[10px] text-zinc-400">Admins & super admins only — enable on this device, then toggle events below.</p>
          </div>
          {pushDebug?.fcmConfigured && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
              FCM active • {pushDebug?.tokenCount ?? 0} devices
            </span>
          )}
        </div>
        <NotificationSettingsCard compact />
        <div className="flex flex-wrap gap-2 pt-1">
          {adminAlertToggles.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              disabled={savingAdminPush || !pushDebug?.fcmConfigured}
              onClick={() => toggleAdminPush(key)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                adminPush[key]
                  ? "bg-primary/10 border-primary/30 text-primary"
                  : "bg-zinc-50 dark:bg-zinc-900/50 border-zinc-200 dark:border-border text-zinc-500"
              }`}
            >
              <Icon className="size-3.5" />
              {label}
              <span className={`size-1.5 rounded-full ${adminPush[key] ? "bg-primary" : "bg-zinc-300"}`} />
            </button>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-zinc-200 dark:border-border">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg text-xs font-semibold transition-colors ${
              activeTab === id
                ? "bg-card border border-b-0 border-zinc-200 dark:border-border text-primary -mb-px"
                : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            }`}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab: Sent Notifications */}
      {activeTab === "history" && (
        <div className="rounded-xl border border-zinc-200 dark:border-border bg-card p-3 shadow-sm min-h-[320px]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 className="text-sm font-bold">Sent</h2>
            <div className="flex items-center gap-2">
              {selectedNotifIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleBulkDelete}
                  disabled={bulkDeleting}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-600 text-white text-[11px] font-bold disabled:opacity-60"
                >
                  {bulkDeleting ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
                  Delete ({selectedNotifIds.length})
                </button>
              )}
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                {notifications.length}
              </span>
            </div>
          </div>

          {loadingHistory ? (
            <div className="flex items-center justify-center py-12 text-zinc-400 gap-2">
              <Loader2 className="size-5 animate-spin" />
              <span className="text-xs">Loading…</span>
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-zinc-400 border border-dashed border-zinc-100 dark:border-zinc-800 rounded-lg">
              <MessageSquare className="size-8 text-zinc-300 mb-1" />
              <p className="text-xs font-semibold">No notifications yet</p>
              <button type="button" onClick={() => openSendModal()} className="mt-2 text-[11px] text-primary font-semibold hover:underline">
                Send first notification
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-zinc-100 dark:border-border max-h-[68vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-zinc-50 dark:bg-zinc-900/50 text-[10px] text-zinc-500 uppercase sticky top-0">
                  <tr>
                    <th className="p-2 w-8" />
                    <th className="p-2 w-8">
                      <button type="button" onClick={toggleAllNotifications} className="text-zinc-400 hover:text-primary">
                        {selectedNotifIds.length === notifications.length && notifications.length > 0
                          ? <CheckSquare className="size-3.5" />
                          : <Square className="size-3.5" />}
                      </button>
                    </th>
                    <th className="p-2 text-left">Title</th>
                    <th className="p-2 text-left hidden md:table-cell">Target</th>
                    <th className="p-2 text-left hidden lg:table-cell">Flags</th>
                    <th className="p-2 text-left hidden sm:table-cell">Sent</th>
                    <th className="p-2 text-right w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-border">
                  {notifications.map((n) => {
                    const selected = selectedNotifIds.includes(n.id);
                    const expanded = expandedNotifId === n.id;
                    const pushLogs = pushLogsByNotifId[n.id];
                    const hasPush = n.send_push === 1;
                    const failedCount = n.push_failed_count || 0;
                    const sentCount = n.push_sent_count || 0;
                    return (
                      <Fragment key={n.id}>
                      <tr className={`hover:bg-zinc-50/80 dark:hover:bg-zinc-900/40 ${selected ? "bg-primary/5" : ""}`}>
                        <td className="p-2 align-top">
                          {hasPush ? (
                            <button
                              type="button"
                              onClick={() => toggleExpandNotif(n.id)}
                              title="Push delivery logs"
                              className="text-zinc-400 hover:text-primary"
                            >
                              {loadingPushLogsId === n.id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : expanded ? (
                                <ChevronUp className="size-3.5" />
                              ) : (
                                <ChevronDown className="size-3.5" />
                              )}
                            </button>
                          ) : null}
                        </td>
                        <td className="p-2 align-top">
                          <button type="button" onClick={() => toggleNotifSelect(n.id)} className="text-zinc-400 hover:text-primary">
                            {selected ? <CheckSquare className="size-3.5 text-primary" /> : <Square className="size-3.5" />}
                          </button>
                        </td>
                        <td className="p-2 align-top min-w-[180px]">
                          <p className="font-semibold text-zinc-800 dark:text-zinc-100 line-clamp-1">{n.title}</p>
                          <p className="text-[10px] text-zinc-500 line-clamp-2 mt-0.5">{n.message}</p>
                          <div className="md:hidden mt-1"><TargetBadge n={n} /></div>
                        </td>
                        <td className="p-2 align-top hidden md:table-cell"><TargetBadge n={n} /></td>
                        <td className="p-2 align-top hidden lg:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {n.send_push === 1 && (
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-0.5 ${
                                sentCount > 0 ? "bg-emerald-50 text-emerald-700" : failedCount > 0 ? "bg-red-50 text-red-600" : "bg-sky-50 text-sky-600"
                              }`}>
                                <Send className="size-2.5" />
                                {sentCount > 0 ? sentCount : failedCount > 0 ? `${failedCount} failed` : "push"}
                              </span>
                            )}
                            {n.enable_popup === 1 && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-600">Popup</span>
                            )}
                            {n.image_url && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-600">Img</span>
                            )}
                          </div>
                        </td>
                        <td className="p-2 align-top hidden sm:table-cell text-[10px] text-zinc-400 whitespace-nowrap">
                          <p>{new Date(n.created_at).toLocaleDateString()}</p>
                          <p>{n.sender_name || "Admin"}</p>
                        </td>
                        <td className="p-2 align-top">
                          <div className="flex justify-end gap-0.5">
                            <button type="button" onClick={() => handleQuickResend(n)} disabled={resendingId === n.id} title="Resend" className="p-1.5 rounded-md text-zinc-400 hover:text-primary hover:bg-primary/10 disabled:opacity-50">
                              {resendingId === n.id ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
                            </button>
                            <button type="button" onClick={() => openResendModal(n)} title="Edit & resend" className="p-1.5 rounded-md text-zinc-400 hover:text-violet-600 hover:bg-violet-50">
                              <Copy className="size-3.5" />
                            </button>
                            <button type="button" onClick={() => handleDelete(n.id)} className="p-1.5 rounded-md text-zinc-400 hover:text-red-500 hover:bg-red-50">
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {expanded && hasPush && (
                        <tr key={`${n.id}-logs`} className="bg-zinc-50/50 dark:bg-zinc-900/30">
                          <td colSpan={7} className="p-2 pl-8">
                            {loadingPushLogsId === n.id ? (
                              <div className="flex items-center gap-2 text-[10px] text-zinc-400 py-2">
                                <Loader2 className="size-3 animate-spin" />
                                Loading push logs…
                              </div>
                            ) : !pushLogs?.length ? (
                              <p className="text-[10px] text-zinc-400 py-2">No push delivery logs for this notification.</p>
                            ) : (
                              <div className="rounded-lg border border-zinc-100 dark:border-border overflow-hidden">
                                <div className="px-2 py-1.5 bg-zinc-100/80 dark:bg-zinc-800/50 flex flex-wrap items-center gap-2 text-[10px]">
                                  <span className="font-bold text-zinc-600 dark:text-zinc-300">Push delivery</span>
                                  <span className="text-emerald-600 font-semibold">{sentCount} sent</span>
                                  {failedCount > 0 && (
                                    <span className="text-red-500 font-semibold">{failedCount} failed</span>
                                  )}
                                </div>
                                <div className="max-h-40 overflow-y-auto divide-y divide-zinc-100 dark:divide-border">
                                  {pushLogs.map((log) => (
                                    <div key={log.id} className="flex items-start justify-between gap-2 px-2 py-1.5 text-[10px]">
                                      <span className="truncate text-zinc-600 dark:text-zinc-300">
                                        {log.user_name || `User #${log.user_id}`}
                                        {log.client_id ? ` (${log.client_id})` : ""}
                                      </span>
                                      <span className={`shrink-0 font-bold ${
                                        log.status === "sent" ? "text-emerald-600" : log.status === "failed" ? "text-red-500" : "text-amber-600"
                                      }`}>
                                        {log.status === "failed"
                                          ? explainPushError(log.error_code, log.error_message)
                                          : log.status}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab: Push Users */}
      {activeTab === "users" && (
        <div className="rounded-xl border border-zinc-200 dark:border-border bg-card p-3 shadow-sm space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold">Push Users</h2>
              <p className="text-[10px] text-zinc-500">
                {pushDebug?.tokenCount ?? 0} devices • {pushUsersTotal} users
              </p>
            </div>
            <button
              type="button"
              disabled={!selectedPushUsers.length}
              onClick={() => openSendModal(selectedPushUsers)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold disabled:opacity-50"
            >
              <Send className="size-4" />
              Send to {selectedPushUsers.length || "selected"}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 text-zinc-400 size-4" />
              <input
                type="text"
                value={pushUsersSearch}
                onChange={(e) => { setPushUsersSearch(e.target.value); setPushUsersPage(1); }}
                onKeyDown={(e) => e.key === "Enter" && fetchPushUsers(token)}
                placeholder="Search name, email, phone, client ID, role…"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900 text-xs"
              />
            </div>
            <select
              value={pushUsersFilter}
              onChange={(e) => { setPushUsersFilter(e.target.value); setPushUsersPage(1); }}
              className="rounded-lg border border-zinc-200 dark:border-border bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs"
            >
              <option value="all">All users</option>
              <option value="enabled">Push enabled</option>
              <option value="disabled">Push not enabled</option>
            </select>
            <button
              type="button"
              onClick={() => fetchPushUsers(token)}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-border text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              Search
            </button>
          </div>

          {loadingPushUsers ? (
            <div className="flex justify-center py-12">
              <Loader2 className="size-8 animate-spin text-zinc-400" />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-zinc-100 dark:border-border">
                <table className="w-full text-xs">
                  <thead className="bg-zinc-50 dark:bg-zinc-900/50 text-[10px] text-zinc-500 uppercase">
                    <tr>
                      <th className="p-2 text-left w-8">
                        <button type="button" onClick={toggleAllOnPage} className="text-zinc-400 hover:text-primary">
                          {pushUsers.length > 0 && pushUsers.every((u) => selectedPushUsers.some((s) => s.id === u.id))
                            ? <CheckSquare className="size-4" />
                            : <Square className="size-4" />}
                        </button>
                      </th>
                      <th className="p-2 text-left">User</th>
                      <th className="p-2 text-left hidden md:table-cell">Email</th>
                      <th className="p-2 text-left hidden sm:table-cell">Client ID</th>
                      <th className="p-2 text-left hidden lg:table-cell">Role</th>
                      <th className="p-2 text-left">Push</th>
                      <th className="p-2 text-left hidden xl:table-cell">Registered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-border">
                    {pushUsers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-zinc-400 text-xs">No users found</td>
                      </tr>
                    ) : (
                      pushUsers.map((u) => {
                        const selected = selectedPushUsers.some((s) => s.id === u.id);
                        return (
                          <tr
                            key={u.id}
                            onClick={() => togglePushUser(u)}
                            className={`cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900/50 ${selected ? "bg-primary/5" : ""}`}
                          >
                            <td className="p-2">
                              {selected ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4 text-zinc-300" />}
                            </td>
                            <td className="p-3">
                              <p className="font-semibold">{u.name}</p>
                              <p className="text-xs text-zinc-400 md:hidden truncate max-w-[200px]">{u.email || u.client_id || "—"}</p>
                            </td>
                            <td className="p-2 hidden md:table-cell text-zinc-600 dark:text-zinc-300 text-[10px] truncate max-w-[200px]">
                              {u.email || "—"}
                            </td>
                            <td className="p-2 hidden sm:table-cell text-zinc-500">{u.client_id || "—"}</td>
                            <td className="p-2 hidden lg:table-cell">
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                                {u.role || "user"}
                              </span>
                            </td>
                            <td className="p-3">
                              {Number(u.push_enabled) === 1 ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded-full">
                                  <CheckCircle2 className="size-3" /> Enabled
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-full">
                                  <XCircle className="size-3" /> Not enabled
                                </span>
                              )}
                            </td>
                            <td className="p-2 hidden xl:table-cell text-[10px] text-zinc-400">
                              {u.push_registered_at ? new Date(u.push_registered_at).toLocaleString() : "—"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {pushUsersTotal > 50 && (
                <div className="flex items-center justify-between text-sm">
                  <button
                    type="button"
                    disabled={pushUsersPage <= 1}
                    onClick={() => setPushUsersPage((p) => p - 1)}
                    className="px-3 py-1.5 rounded-lg border disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-zinc-500 text-xs">
                    Page {pushUsersPage} of {Math.ceil(pushUsersTotal / 50)}
                  </span>
                  <button
                    type="button"
                    disabled={pushUsersPage >= Math.ceil(pushUsersTotal / 50)}
                    onClick={() => setPushUsersPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg border disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab: Debug (only when enabled) */}
      {activeTab === "debug" && debugEnabled && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3 dark:border-sky-900/50 dark:bg-sky-950/20 space-y-2">
          <div className="flex items-center gap-2">
            <Bug className="size-4 text-sky-600" />
            <h2 className="text-sm font-bold text-sky-900 dark:text-sky-100">Push Debug</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
            <div className="rounded-md bg-white/80 p-2 dark:bg-zinc-900/50">
              <p className="text-zinc-500">FCM configured</p>
              <p className="mt-1 font-bold">{pushDebug?.fcmConfigured ? "Yes" : "No"}</p>
            </div>
            <div className="rounded-md bg-white/80 p-2 dark:bg-zinc-900/50">
              <p className="text-zinc-500">Devices</p>
              <p className="mt-0.5 font-bold">{pushDebug?.tokenCount ?? 0}</p>
            </div>
            <div className="rounded-md bg-white/80 p-2 dark:bg-zinc-900/50 col-span-2">
              <p className="text-zinc-500">Last send result</p>
              <p className="mt-1 font-bold">
                {lastSendDebug
                  ? lastSendDebug.skipped
                    ? `Skipped (${lastSendDebug.reason})`
                    : `Sent ${lastSendDebug.sent || 0}, Failed ${lastSendDebug.failed || 0}`
                  : "—"}
              </p>
            </div>
          </div>

          {lastSendDebug?.details?.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-zinc-500">Last send details</p>
              {lastSendDebug.details.map((d, i) => (
                <div key={i} className="flex items-center gap-2 text-xs rounded-lg bg-white/70 px-3 py-2 dark:bg-zinc-900/40">
                  {d.status === "sent" ? <CheckCircle2 className="size-3.5 text-emerald-600" /> : <XCircle className="size-3.5 text-red-500" />}
                  <span>User #{d.userId}</span>
                  <span className="font-semibold">{d.status}</span>
                  {d.error && <span className="text-red-500">{explainPushError(d.error, d.message)}</span>}
                </div>
              ))}
            </div>
          )}

          {pushDebug?.recentLogs?.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-zinc-500 mb-2">Recent push attempts</p>
              <div className="max-h-64 overflow-y-auto space-y-1">
                {pushDebug.recentLogs.map((log) => (
                  <div key={log.id} className="text-xs rounded bg-white/70 px-3 py-2 dark:bg-zinc-900/40 flex justify-between gap-2">
                    <span className="truncate">
                      {log.notification_title || "—"} → {log.user_name || `User #${log.user_id}`}
                    </span>
                    <span className={`shrink-0 font-bold ${log.status === "sent" ? "text-emerald-600" : log.status === "failed" ? "text-red-500" : "text-amber-600"}`}>
                      {log.status === "failed" ? `✗ ${explainPushError(log.error_code, log.error_message)}` : log.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(pushDebug?.tokenCount ?? 0) === 0 && (
            <p className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="size-4 shrink-0" />
              No devices registered. Users must enable notifications in Profile → Settings.
            </p>
          )}

          <p className="text-[11px] text-zinc-500">
            Debug tab is controlled in Admin → Settings → Push / FCM → &quot;Show push debug tab&quot;.
          </p>
        </div>
      )}
    </div>
  );
}
