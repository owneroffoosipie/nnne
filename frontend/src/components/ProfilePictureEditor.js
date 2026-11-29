"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import UserAvatar from "@/components/UserAvatar";
import { getClientApiBase } from "@/lib/apiBase";
import { patchStoredUser } from "@/lib/userSession";

export default function ProfilePictureEditor({ user, onUpdated, avatarSize = "lg", showRemove = true }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const applyUser = (nextUser) => {
    if (!nextUser) return;
    patchStoredUser(nextUser);
    onUpdated?.(nextUser);
  };

  const uploadFile = async (file) => {
    const token = localStorage.getItem("token");
    if (!token) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("photo", file);
      const res = await fetch(`${getClientApiBase()}/api/user/me/profile-picture`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Upload failed");
      applyUser(data.user || { ...user, profilePicture: data.profilePicture });
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removePicture = async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    setUploading(true);
    setError("");
    try {
      const res = await fetch(`${getClientApiBase()}/api/user/me/profile-picture`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Remove failed");
      applyUser(data.user || { ...user, profilePicture: null });
    } catch (err) {
      setError(err.message || "Remove failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div className="relative inline-flex">
        <UserAvatar
          name={user?.name}
          profilePicture={user?.profilePicture}
          size={avatarSize}
          rounded="rounded-full"
          showDefaultArt
          className="ring-2 ring-white shadow-md dark:ring-zinc-900"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-[1.5px] border-white bg-primary text-white shadow-sm hover:opacity-90 disabled:opacity-60 dark:border-zinc-900"
          aria-label="Change profile photo"
        >
          {uploading ? <Loader2 className="size-2.5 animate-spin" /> : <Camera className="size-2.5" strokeWidth={2.5} />}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) uploadFile(file);
          }}
        />
      </div>
      {showRemove && user?.profilePicture ? (
        <button
          type="button"
          disabled={uploading}
          onClick={removePicture}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 disabled:opacity-60 dark:text-red-400"
        >
          <Trash2 className="size-3.5" />
          Remove photo
        </button>
      ) : null}
      {error ? <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}
