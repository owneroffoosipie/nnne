"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { getClientApiBase } from "@/lib/apiBase";
import { 
  Lock, 
  Unlock, 
  LogOut, 
  Power, 
  User, 
  Key, 
  Loader2, 
  Settings, 
  Info,
  ShieldCheck,
  Search,
  Trash2,
  Database,
  RefreshCcw,
  Users,
  AlertTriangle
} from "lucide-react";

export default function TubelightPage() {
  const [clickCount, setClickCount] = useState(0);
  const [isFlickering, setIsFlickering] = useState(false);
  const [lightOn, setLightOn] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  
  // Login fields
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  
  // Auth & Controls
  const [token, setToken] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [settings, setSettings] = useState({
    disableNewRegistration: false,
    disableAllLogins: false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [activeTab, setActiveTab] = useState("settings"); // "settings", "users", "tables"

  // User list state
  const [usersList, setUsersList] = useState([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [deletingUserId, setDeletingUserId] = useState(null);
  
  // Database table state
  const [tablesList, setTablesList] = useState([]);
  const [isLoadingTables, setIsLoadingTables] = useState(false);
  
  // Confirmations
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(null);
  const [confirmTableAction, setConfirmTableAction] = useState(null); // { type: 'truncate' | 'drop', tableName: string }
  const [confirmInputText, setConfirmInputText] = useState("");
  const [actionError, setActionError] = useState("");

  // Retrieve token and verify auth on load
  useEffect(() => {
    const savedToken = localStorage.getItem("tubelight_token");
    if (savedToken) {
      setToken(savedToken);
      setIsAuthenticated(true);
      setLightOn(true);
      setShowLogin(false);
      fetchSettings(savedToken);
    }
  }, []);

  // Sync data when tabs or auth state changes
  useEffect(() => {
    if (isAuthenticated && token) {
      if (activeTab === "users") {
        fetchUsers(token);
      } else if (activeTab === "tables") {
        fetchTables(token);
      }
    }
  }, [activeTab, isAuthenticated, token]);

  // Fetch settings from backend
  const fetchSettings = async (authToken) => {
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/tubelight/settings`, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.settings) {
          setSettings(data.settings);
        }
      } else if (res.status === 401 || res.status === 403) {
        handleLogout();
      }
    } catch (err) {
      console.error("Failed to fetch settings:", err);
    }
  };

  // Fetch all users
  const fetchUsers = async (authToken) => {
    setIsLoadingUsers(true);
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/tubelight/users`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.users) {
          setUsersList(data.users);
        }
      }
    } catch (err) {
      console.error("Failed to fetch users:", err);
    } finally {
      setIsLoadingUsers(false);
    }
  };

  // Fetch all DB tables
  const fetchTables = async (authToken) => {
    setIsLoadingTables(true);
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/tubelight/tables`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.tables) {
          setTablesList(data.tables);
        }
      }
    } catch (err) {
      console.error("Failed to fetch tables:", err);
    } finally {
      setIsLoadingTables(false);
    }
  };

  // Delete specific user
  const handleDeleteUser = async (userId) => {
    setDeletingUserId(userId);
    setActionError("");
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/tubelight/users/${userId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setUsersList((prev) => prev.filter((u) => u.id !== userId));
        setConfirmDeleteUser(null);
      } else {
        const errData = await res.json().catch(() => ({}));
        setActionError(errData.error || "Failed to delete user.");
      }
    } catch (err) {
      setActionError("Network error deleting user.");
    } finally {
      setDeletingUserId(null);
    }
  };

  // Truncate DB Table
  const handleTruncateTable = async (tableName) => {
    if (confirmInputText !== tableName) {
      setActionError("Table name matching confirmation failed.");
      return;
    }
    setIsSaving(true);
    setActionError("");
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/tubelight/tables/${tableName}/truncate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setConfirmTableAction(null);
        setConfirmInputText("");
        setFeedback(`Table ${tableName} truncated successfully.`);
        setTimeout(() => setFeedback(""), 3000);
      } else {
        const errData = await res.json().catch(() => ({}));
        setActionError(errData.error || `Failed to truncate ${tableName}.`);
      }
    } catch (err) {
      setActionError("Network error. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  // Drop DB Table
  const handleDropTable = async (tableName) => {
    if (confirmInputText !== tableName) {
      setActionError("Table name matching confirmation failed.");
      return;
    }
    setIsSaving(true);
    setActionError("");
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/tubelight/tables/${tableName}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setTablesList((prev) => prev.filter((t) => t !== tableName));
        setConfirmTableAction(null);
        setConfirmInputText("");
        setFeedback(`Table ${tableName} dropped successfully.`);
        setTimeout(() => setFeedback(""), 3000);
      } else {
        const errData = await res.json().catch(() => ({}));
        setActionError(errData.error || `Failed to drop ${tableName}.`);
      }
    } catch (err) {
      setActionError("Network error. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  // Toggle settings
  const handleToggleSetting = async (key) => {
    if (isSaving) return;
    setIsSaving(true);
    setFeedback("");
    
    const newSettings = {
      ...settings,
      [key]: !settings[key],
    };

    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/tubelight/settings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(newSettings),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setSettings(data.settings);
          setFeedback("System controls synchronized successfully.");
          setTimeout(() => setFeedback(""), 3000);
        }
      } else {
        const data = await res.json().catch(() => ({}));
        setFeedback(data.error || "Sync failed. Try again.");
      }
    } catch (err) {
      setFeedback("Network synchronization error.");
    } finally {
      setIsSaving(false);
    }
  };

  // Handle click on tubelight
  const handleTubelightClick = () => {
    if (showLogin || isAuthenticated) return;

    const nextCount = clickCount + 1;
    setClickCount(nextCount);

    // Trigger visual flicker effect
    setIsFlickering(true);
    setTimeout(() => setIsFlickering(false), 200);

    if (nextCount >= 10) {
      // Chaotic startup flicker
      setIsFlickering(true);
      let flickerTimes = [50, 150, 200, 350, 400, 600, 750, 850];
      flickerTimes.forEach((time) => {
        setTimeout(() => {
          setLightOn((prev) => !prev);
        }, time);
      });

      setTimeout(() => {
        setIsFlickering(false);
        setLightOn(true);
        setShowLogin(true);
      }, 1000);
    }
  };

  // Submit credentials
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError("");
    if (!id.trim() || !password.trim()) {
      setLoginError("Both fields are required.");
      return;
    }

    setIsLoggingIn(true);
    try {
      const apiBase = getClientApiBase();
      const res = await fetch(`${apiBase}/api/tubelight/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: id.trim(), password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || "Authentication failed.");
        setLightOn(false);
        setTimeout(() => setLightOn(true), 200);
        return;
      }

      if (data.token) {
        localStorage.setItem("tubelight_token", data.token);
        setToken(data.token);
        setIsAuthenticated(true);
        setShowLogin(false);
        fetchSettings(data.token);
      }
    } catch (err) {
      setLoginError("Unable to establish backend link.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Log out
  const handleLogout = () => {
    localStorage.removeItem("tubelight_token");
    setToken("");
    setIsAuthenticated(false);
    setShowLogin(false);
    setClickCount(0);
    setLightOn(false);
    setId("");
    setPassword("");
    setLoginError("");
    setConfirmDeleteUser(null);
    setConfirmTableAction(null);
    setConfirmInputText("");
    setActionError("");
    setActiveTab("settings");
  };

  // Filter users based on search
  const filteredUsers = usersList.filter(
    (u) =>
      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.phone.includes(userSearch)
  );

  return (
    <div className="relative min-h-screen bg-[#090b0e] text-zinc-100 flex flex-col items-center justify-start overflow-y-auto pb-16 font-sans">
      {/* Background Ambient Glow */}
      <div 
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[350px] rounded-full transition-all duration-300 pointer-events-none filter blur-[150px] opacity-25"
        style={{
          background: lightOn 
            ? "radial-gradient(circle, rgba(186,230,253,0.8) 0%, rgba(56,189,248,0.2) 70%, rgba(9,11,14,0) 100%)" 
            : "radial-gradient(circle, rgba(255,255,255,0.05) 0%, rgba(9,11,14,0) 100%)"
        }}
      />

      {/* Ceiling Hanging Cord & Tubelight */}
      <div className="relative flex flex-col items-center pt-0 mb-10 select-none cursor-pointer" onClick={handleTubelightClick}>
        {/* Hanging wires */}
        <div className="flex gap-40 justify-center">
          <div className="w-[1.5px] h-24 bg-zinc-700 opacity-60" />
          <div className="w-[1.5px] h-24 bg-zinc-700 opacity-60" />
        </div>
        
        {/* Tubelight Fixture Frame */}
        <div className="w-56 h-3 bg-zinc-800 rounded-t-sm border border-zinc-700 flex items-center justify-between px-4 -mt-[1px] relative shadow-lg">
          <span className="text-[6px] text-zinc-600 font-mono tracking-widest uppercase">TL-2040</span>
          <span className="text-[6px] text-zinc-600 font-mono">100W</span>
        </div>

        {/* Tubelight Bulb */}
        <div 
          className={`w-52 h-4 rounded-b-md transition-all duration-75 relative -mt-[1px] border border-zinc-800/80 ${
            lightOn 
              ? "bg-white shadow-[0_0_20px_#e0f2fe,0_0_35px_#bae6fd,0_0_50px_#7dd3fc,inset_0_1px_2px_#ffffff]" 
              : "bg-zinc-900 shadow-inner"
          }`}
        >
          {lightOn && (
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent animate-pulse" />
          )}
        </div>

        {/* Dynamic Electric Sparks/Buzz indicator */}
        <AnimatePresence>
          {isFlickering && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="absolute -bottom-6 text-sky-400 font-mono text-[9px] uppercase font-bold tracking-widest bg-sky-950/80 px-2 py-0.5 rounded border border-sky-800"
            >
              ⚡ buzz ⚡
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main Content Area */}
      <div className="w-full max-w-4xl px-6 z-10 flex flex-col items-center">
        
        <AnimatePresence mode="wait">
          {/* Glassmorphic Login Modal */}
          {showLogin && !isAuthenticated && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="w-full max-w-md backdrop-blur-md bg-white/[0.03] border border-white/10 rounded-2xl p-8 shadow-[0_20px_50px_rgba(0,0,0,0.5)] relative overflow-hidden"
            >
              <div className="absolute top-2 right-3 font-mono text-[8px] text-zinc-600">SYS_AUTH_v1.0</div>
              
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 rounded-lg bg-sky-950/50 border border-sky-800/40 text-sky-400">
                  <Lock className="size-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white tracking-wide">System Authorization</h2>
                  <p className="text-zinc-500 text-xs">Unlock tubelight control nodes</p>
                </div>
              </div>

              {loginError && (
                <div className="mb-5 rounded-lg border border-red-900/50 bg-red-950/20 px-4 py-3 text-xs font-semibold text-red-400">
                  {loginError}
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400 tracking-wider uppercase">Tubelight ID</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={id}
                      onChange={(e) => setId(e.target.value)}
                      placeholder="Enter ID"
                      className="w-full bg-zinc-950/60 border border-zinc-800 rounded-lg px-4 py-3 pl-10 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500 transition-colors"
                      required
                    />
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-zinc-600" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400 tracking-wider uppercase">Password</label>
                  <div className="relative">
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-zinc-950/60 border border-zinc-800 rounded-lg px-4 py-3 pl-10 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500 transition-colors"
                      required
                    />
                    <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-zinc-600" />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full bg-sky-600 hover:bg-sky-500 disabled:bg-sky-800/50 text-white font-bold text-xs uppercase tracking-widest py-3.5 rounded-lg shadow-lg hover:shadow-sky-500/10 transition-all flex items-center justify-center gap-2 mt-2"
                >
                  {isLoggingIn ? (
                    <>
                      <Loader2 className="size-4 animate-spin text-white" />
                      Authorizing...
                    </>
                  ) : (
                    "Authorize Session"
                  )}
                </button>
              </form>
            </motion.div>
          )}

          {/* Secure Controls Panel */}
          {isAuthenticated && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="w-full backdrop-blur-md bg-white/[0.03] border border-white/10 rounded-2xl p-6 md:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.5)] relative"
            >
              {/* Header */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-zinc-800/80">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-950/50 border border-emerald-800/40 text-emerald-400">
                    <ShieldCheck className="size-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white tracking-wide">Tubelight Advanced Backdoor</h2>
                    <p className="text-[10px] text-emerald-400/80 font-mono">Control Nodes Connected</p>
                  </div>
                </div>

                {/* Tab Navigation */}
                <div className="flex gap-1.5 bg-zinc-950/80 border border-zinc-850 p-1 rounded-lg">
                  <button
                    onClick={() => setActiveTab("settings")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all ${
                      activeTab === "settings"
                        ? "bg-zinc-800 text-white shadow"
                        : "text-zinc-550 hover:text-zinc-300"
                    }`}
                  >
                    <Settings className="size-3.5" />
                    Toggles
                  </button>
                  <button
                    onClick={() => setActiveTab("users")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all ${
                      activeTab === "users"
                        ? "bg-zinc-800 text-white shadow"
                        : "text-zinc-550 hover:text-zinc-300"
                    }`}
                  >
                    <Users className="size-3.5" />
                    Users
                  </button>
                  <button
                    onClick={() => setActiveTab("tables")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all ${
                      activeTab === "tables"
                        ? "bg-zinc-800 text-white shadow"
                        : "text-zinc-550 hover:text-zinc-300"
                    }`}
                  >
                    <Database className="size-3.5" />
                    Database
                  </button>
                </div>

                <button
                  onClick={handleLogout}
                  className="p-2 rounded-lg bg-zinc-900/80 hover:bg-red-950/30 hover:text-red-400 border border-zinc-800/80 hover:border-red-900/50 transition-colors self-start md:self-auto"
                  title="Logout"
                >
                  <LogOut className="size-4" />
                </button>
              </div>

              {/* Status and Action feedback */}
              {feedback && (
                <motion.div 
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-4 text-[10px] font-semibold text-emerald-400 font-mono flex items-center gap-1.5 justify-center py-2 bg-emerald-950/20 rounded border border-emerald-900/30"
                >
                  <Info className="size-3.5" />
                  {feedback}
                </motion.div>
              )}

              {actionError && (
                <motion.div 
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-4 text-[10px] font-semibold text-red-400 font-mono flex items-center gap-1.5 justify-center py-2 bg-red-950/20 rounded border border-red-900/30"
                >
                  <AlertTriangle className="size-3.5" />
                  {actionError}
                </motion.div>
              )}

              {/* TABS CONTAINER */}
              <div className="min-h-[250px]">
                
                {/* 1. SETTINGS TAB */}
                {activeTab === "settings" && (
                  <motion.div 
                    initial={{ opacity: 0 }} 
                    animate={{ opacity: 1 }} 
                    className="space-y-5"
                  >
                    <div className="flex items-center justify-between p-4 rounded-lg bg-zinc-950/40 border border-zinc-900/80">
                      <div className="space-y-0.5">
                        <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wide">New Registrations</h3>
                        <p className="text-[10px] text-zinc-500 max-w-[500px]">
                          Disable to block any registration attempts. The form will spin indefinitely and never save or return errors.
                        </p>
                      </div>
                      <button
                        onClick={() => handleToggleSetting("disableNewRegistration")}
                        className={`w-12 h-6 rounded-full transition-colors relative flex items-center px-1 focus:outline-none ${
                          settings.disableNewRegistration ? "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.3)]" : "bg-zinc-800"
                        }`}
                      >
                        <motion.div
                          layout
                          className="size-4 rounded-full bg-white shadow-md"
                          animate={{ x: settings.disableNewRegistration ? 24 : 0 }}
                          transition={{ type: "spring", stiffness: 500, damping: 30 }}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between p-4 rounded-lg bg-zinc-950/40 border border-zinc-900/80">
                      <div className="space-y-0.5">
                        <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wide">All Logins</h3>
                        <p className="text-[10px] text-zinc-500 max-w-[500px]">
                          Disable to block all login inputs. The submit button will spin indefinitely and prevent authorization redirects.
                        </p>
                      </div>
                      <button
                        onClick={() => handleToggleSetting("disableAllLogins")}
                        className={`w-12 h-6 rounded-full transition-colors relative flex items-center px-1 focus:outline-none ${
                          settings.disableAllLogins ? "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.3)]" : "bg-zinc-800"
                        }`}
                      >
                        <motion.div
                          layout
                          className="size-4 rounded-full bg-white shadow-md"
                          animate={{ x: settings.disableAllLogins ? 24 : 0 }}
                          transition={{ type: "spring", stiffness: 500, damping: 30 }}
                        />
                      </button>
                    </div>

                    <div className="p-3.5 bg-zinc-950/80 border border-zinc-900 rounded-lg font-mono text-[9px] text-zinc-500 leading-normal space-y-1">
                      <div className="flex justify-between">
                        <span>Registration node lock:</span>
                        <span className={settings.disableNewRegistration ? "text-red-400 font-bold" : "text-emerald-400"}>
                          {settings.disableNewRegistration ? "LOCK ACTIVE" : "OFFLINED"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Authentication node lock:</span>
                        <span className={settings.disableAllLogins ? "text-red-400 font-bold" : "text-emerald-400"}>
                          {settings.disableAllLogins ? "LOCK ACTIVE" : "OFFLINED"}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* 2. USERS TAB */}
                {activeTab === "users" && (
                  <motion.div 
                    initial={{ opacity: 0 }} 
                    animate={{ opacity: 1 }} 
                    className="space-y-4"
                  >
                    {/* Search bar & Refresh */}
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Search users by name, email or phone..."
                          className="w-full bg-zinc-950/60 border border-zinc-850 rounded-lg py-2 pl-9 pr-4 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700"
                        />
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-zinc-600" />
                      </div>
                      <button
                        onClick={() => fetchUsers(token)}
                        className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-850 border border-zinc-850 text-zinc-400 transition-colors"
                        title="Reload users"
                      >
                        <RefreshCcw className="size-3.5" />
                      </button>
                    </div>

                    {/* Users list */}
                    <div className="border border-zinc-850 bg-zinc-950/30 rounded-xl overflow-hidden max-h-[400px] overflow-y-auto">
                      {isLoadingUsers ? (
                        <div className="flex flex-col items-center justify-center py-12 gap-2 text-zinc-500">
                          <Loader2 className="size-6 animate-spin text-zinc-600" />
                          <span className="text-[10px] uppercase tracking-wider font-mono">Streaming accounts...</span>
                        </div>
                      ) : filteredUsers.length === 0 ? (
                        <div className="text-center py-12 text-zinc-650 text-xs">
                          No users found matching search details.
                        </div>
                      ) : (
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-zinc-950/80 border-b border-zinc-850 text-zinc-500 font-mono text-[9px] uppercase tracking-wider">
                              <th className="p-3">User Details</th>
                              <th className="p-3">Contact</th>
                              <th className="p-3">Role / Status</th>
                              <th className="p-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-850/50">
                            {filteredUsers.map((user) => (
                              <tr key={user.id} className="hover:bg-white/[0.01] transition-colors">
                                <td className="p-3">
                                  <div className="font-semibold text-zinc-200">{user.name}</div>
                                  <div className="text-[10px] text-zinc-500 font-mono">{user.email}</div>
                                </td>
                                <td className="p-3 text-zinc-400 font-mono text-[10px]">
                                  {user.phone || "No phone"}
                                </td>
                                <td className="p-3">
                                  <span className={`inline-block px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider font-mono ${
                                    user.role === "admin" 
                                      ? "bg-purple-950/50 text-purple-400 border border-purple-900/40" 
                                      : "bg-zinc-900 text-zinc-400 border border-zinc-850"
                                  }`}>
                                    {user.role}
                                  </span>
                                  <span className={`inline-block ml-1.5 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider font-mono ${
                                    user.status === "approved" 
                                      ? "bg-emerald-950/50 text-emerald-400 border border-emerald-900/40" 
                                      : "bg-amber-950/50 text-amber-400 border border-amber-900/40"
                                  }`}>
                                    {user.status}
                                  </span>
                                </td>
                                <td className="p-3 text-right">
                                  <button
                                    onClick={() => {
                                      setActionError("");
                                      setConfirmDeleteUser(user);
                                    }}
                                    className="p-1.5 rounded bg-red-950/30 border border-red-900/35 hover:bg-red-900/40 text-red-400 transition-colors"
                                    title="Delete User"
                                  >
                                    <Trash2 className="size-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </motion.div>
                )}

                {/* 3. DATABASE TAB */}
                {activeTab === "tables" && (
                  <motion.div 
                    initial={{ opacity: 0 }} 
                    animate={{ opacity: 1 }} 
                    className="space-y-4"
                  >
                    <div className="flex justify-between items-center">
                      <div className="text-[10px] text-zinc-550 uppercase tracking-widest font-mono">
                        Available MySQL Schemas
                      </div>
                      <button
                        onClick={() => fetchTables(token)}
                        className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-850 border border-zinc-850 text-zinc-400 transition-colors"
                        title="Reload tables"
                      >
                        <RefreshCcw className="size-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[400px] overflow-y-auto pr-1">
                      {isLoadingTables ? (
                        <div className="col-span-2 flex flex-col items-center justify-center py-12 gap-2 text-zinc-500">
                          <Loader2 className="size-6 animate-spin text-zinc-600" />
                          <span className="text-[10px] uppercase tracking-wider font-mono">Interrogating schemas...</span>
                        </div>
                      ) : tablesList.length === 0 ? (
                        <div className="col-span-2 text-center py-12 text-zinc-650 text-xs">
                          No database tables found in current configuration.
                        </div>
                      ) : (
                        tablesList.map((tableName) => (
                          <div 
                            key={tableName} 
                            className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-950/40 border border-zinc-900 hover:border-zinc-800 transition-all group"
                          >
                            <div className="flex items-center gap-2.5">
                              <Database className="size-4 text-sky-550 group-hover:scale-110 transition-transform" />
                              <span className="text-xs font-semibold text-zinc-300 font-mono tracking-wide">{tableName}</span>
                            </div>
                            
                            <div className="flex gap-1.5 opacity-80 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => {
                                  setActionError("");
                                  setConfirmInputText("");
                                  setConfirmTableAction({ type: "truncate", tableName });
                                }}
                                className="px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider bg-amber-950/30 hover:bg-amber-900/40 border border-amber-900/30 text-amber-400 transition-colors"
                              >
                                Truncate
                              </button>
                              <button
                                onClick={() => {
                                  setActionError("");
                                  setConfirmInputText("");
                                  setConfirmTableAction({ type: "drop", tableName });
                                }}
                                className="px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider bg-red-950/30 hover:bg-red-900/40 border border-red-900/30 text-red-400 transition-colors"
                              >
                                Drop
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}

              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* CONFIRMATION OVERLAYS / MODALS */}
      <AnimatePresence>
        {/* User Delete Confirmation */}
        {confirmDeleteUser && (
          <div className="fixed inset-0 bg-[#090b0e]/95 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm bg-zinc-950 border border-zinc-850 p-6 rounded-2xl shadow-2xl relative"
            >
              <div className="absolute top-2 right-3 text-[7px] text-zinc-700 font-mono">SYS_RM_USER</div>
              <div className="text-center space-y-3">
                <div className="mx-auto w-10 h-10 rounded-full bg-red-950/40 border border-red-900/40 flex items-center justify-center text-red-400">
                  <AlertTriangle className="size-5" />
                </div>
                <h3 className="text-sm font-bold text-white tracking-wide">Confirm User Termination</h3>
                <p className="text-zinc-400 text-[11px] leading-relaxed">
                  Are you absolutely sure you want to permanently delete user <strong className="text-zinc-200">{confirmDeleteUser.name}</strong> ({confirmDeleteUser.email})? This bypasses standard foreign key barriers.
                </p>
                <div className="flex gap-2 pt-3">
                  <button
                    onClick={() => setConfirmDeleteUser(null)}
                    className="flex-1 bg-zinc-900 hover:bg-zinc-850 border border-zinc-850 text-zinc-400 font-bold text-[10px] uppercase tracking-wider py-2.5 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleDeleteUser(confirmDeleteUser.id)}
                    disabled={deletingUserId !== null}
                    className="flex-1 bg-red-600 hover:bg-red-500 disabled:bg-red-800/40 text-white font-bold text-[10px] uppercase tracking-wider py-2.5 rounded-lg transition-all flex items-center justify-center gap-1.5"
                  >
                    {deletingUserId !== null ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      "Delete User"
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* Database Table Actions Confirmation */}
        {confirmTableAction && (
          <div className="fixed inset-0 bg-[#090b0e]/95 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md bg-zinc-950 border border-zinc-850 p-6 rounded-2xl shadow-2xl relative"
            >
              <div className="absolute top-2 right-3 text-[7px] text-zinc-700 font-mono">DB_MAINTENANCE_OP</div>
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-red-950/40 border border-red-900/40 text-red-400">
                    <AlertTriangle className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white tracking-wide uppercase">
                      Confirm Table {confirmTableAction.type === "drop" ? "Drop" : "Truncate"}
                    </h3>
                    <p className="text-zinc-500 text-[10px]">Irreversible database modification</p>
                  </div>
                </div>

                <p className="text-zinc-400 text-[11px] leading-relaxed">
                  Executing this operation will {confirmTableAction.type === "drop" ? "DROP (completely delete)" : "TRUNCATE (clear all rows in)"} table <strong className="text-zinc-200 font-mono">{confirmTableAction.tableName}</strong>. This bypasses structural check nodes.
                </p>

                <div className="space-y-1.5 p-3 rounded-lg bg-red-950/10 border border-red-900/25">
                  <label className="text-[9px] font-bold text-red-400 uppercase tracking-widest block">
                    Type <span className="font-mono underline text-red-300">{confirmTableAction.tableName}</span> to confirm:
                  </label>
                  <input
                    type="text"
                    value={confirmInputText}
                    onChange={(e) => setConfirmInputText(e.target.value)}
                    placeholder="Enter table name"
                    className="w-full bg-zinc-950 border border-zinc-900 rounded-md px-3 py-2 text-xs text-white placeholder:text-zinc-800 focus:outline-none focus:border-red-500 transition-colors font-mono"
                    required
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    onClick={() => {
                      setConfirmTableAction(null);
                      setConfirmInputText("");
                      setActionError("");
                    }}
                    className="flex-1 bg-zinc-900 hover:bg-zinc-850 border border-zinc-850 text-zinc-400 font-bold text-[10px] uppercase tracking-wider py-2.5 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      if (confirmTableAction.type === "drop") {
                        handleDropTable(confirmTableAction.tableName);
                      } else {
                        handleTruncateTable(confirmTableAction.tableName);
                      }
                    }}
                    disabled={isSaving || confirmInputText !== confirmTableAction.tableName}
                    className="flex-1 bg-red-600 hover:bg-red-500 disabled:bg-red-800/20 disabled:text-zinc-650 disabled:border-transparent text-white font-bold text-[10px] uppercase tracking-wider py-2.5 rounded-lg transition-all flex items-center justify-center gap-1.5"
                  >
                    {isSaving ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      `Confirm ${confirmTableAction.type === "drop" ? "Drop" : "Truncate"}`
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
