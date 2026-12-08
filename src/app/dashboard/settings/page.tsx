"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { useToast } from "@/lib/context/NotificationContext";
import { CatLoader } from "@/components/ui/CatLoader";
import { RoundedDropdown } from "@/components/ui/RoundedDropdown";

interface DefaultAvatar {
  name: string;
  url: string;
}

interface SchoolOption {
  id: string;
  name: string;
  city?: string | null;
  country?: string | null;
}

export default function SettingsPage() {
  const { user, isTeacher, updateUser } = useAuth();
  const { toast } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [avatars, setAvatars] = useState<DefaultAvatar[]>([]);
  const [selectedAvatar, setSelectedAvatar] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [schoolsList, setSchoolsList] = useState<SchoolOption[]>([]);
  const [teacherCode, setTeacherCode] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      setIsLoading(true);
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const [res, schoolsRes] = await Promise.all([
        fetch("/api/settings", { headers }),
        fetch("/api/schools"),
      ]);
      const data = await res.json();
      if (schoolsRes.ok) {
        const sData = await schoolsRes.json();
        setSchoolsList(sData.schools || []);
      }
      if (data.avatars) setAvatars(data.avatars);
      if (data.user) {
        setFullName(data.user.full_name || "");
        setEmail(data.user.email || "");
        setPhoneNumber(data.user.phone_number || "");
        setSchoolId(data.user.school_id || "");
        setTeacherCode(data.user.teacher_code || null);
        setSelectedAvatar(data.user.avatar_url || null);
      } else if (user) {
        setFullName(user.full_name || "");
        setEmail(user.email || "");
        setPhoneNumber(user.phone_number || "");
        setSchoolId(user.school_id || "");
        setTeacherCode(user.teacher_code || null);
        setSelectedAvatar(user.avatar_url || null);
      }
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSelectDefaultAvatar = async (url: string) => {
    setSelectedAvatar(url);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ avatar_url: url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save avatar");
      updateUser({ avatar_url: url });
      toast.success("Avatar Updated", "Saved to your profile.");
    } catch (err: unknown) {
      toast.error("Error", err instanceof Error ? err.message : "Could not save avatar.");
    }
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const form = new FormData();
      form.append("file", file);

      const res = await fetch("/api/settings/avatar", {
        method: "POST",
        headers,
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setSelectedAvatar(data.avatar_url);
      updateUser({ avatar_url: data.avatar_url });
      toast.success("Photo Uploaded", "Your custom profile photo is now live.");
    } catch (err: unknown) {
      toast.error("Upload Failed", err instanceof Error ? err.message : "Could not upload photo.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          full_name: fullName,
          email,
          phone_number: phoneNumber,
          school_id: schoolId || null,
          avatar_url: selectedAvatar,
          current_password: currentPassword || undefined,
          new_password: newPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update settings");

      updateUser({
        full_name: data.user.full_name,
        email: data.user.email,
        phone_number: data.user.phone_number,
        school_id: data.user.school_id,
        class_name: data.user.class_name,
        avatar_url: data.user.avatar_url,
      });
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Settings Saved", "Profile details updated in Neon DB.");
    } catch (err: unknown) {
      toast.error("Save Failed", err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const initial = (fullName || user?.full_name || "U").charAt(0).toUpperCase();

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Header */}
      <div className="pb-6 border-b border-border/80">
        <div className="flex items-center gap-2.5 mb-1">
          <span className="w-2.5 h-2.5 rounded-full bg-primary" />
          <span className="text-[11px] font-extrabold uppercase tracking-widest text-primary">
            Account &amp; Preferences
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
          Profile &amp; Avatar Settings
        </h1>
        <p className="text-sm text-muted mt-1">
          Choose a default avatar, upload your own photo, or update your name and password.
        </p>
      </div>

      {isLoading ? (
        <div className="py-24 flex justify-center">
          <CatLoader size="lg" text="Loading settings..." />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Avatar Studio Card */}
          <div className="lg:col-span-5 p-6 rounded-3xl bg-surface border border-border/80 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-secondary text-white font-black text-xl flex items-center justify-center overflow-hidden border border-border shadow-xs shrink-0">
                  {selectedAvatar ? (
                    <img
                      src={selectedAvatar}
                      alt="Selected avatar"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{initial}</span>
                  )}
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-foreground">Your Avatar</h2>
                  <p className="text-xs text-muted">
                    Pick from saved avatars or upload your own photo.
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelectDefaultAvatar("")}
                  disabled={!selectedAvatar}
                  className="h-10 px-4 rounded-full border border-border bg-background hover:bg-surface-hover disabled:opacity-50 text-xs font-bold text-foreground cursor-pointer text-center transition-all"
                >
                  Use Initials ({initial})
                </button>
              </div>
            </div>

            {/* Default Avatars from public/avatars/ */}
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted mb-2.5">
                Default Avatars ({avatars.length})
              </p>
              {avatars.length === 0 ? (
                <div className="p-4 rounded-2xl bg-background border border-dashed border-border text-xs text-muted">
                  Drop any avatar images (`.png`, `.jpg`, `.webp`, `.svg`) into{" "}
                  <code className="font-mono font-bold text-foreground">platform/public/avatars/</code>{" "}
                  and they will automatically appear here for everyone to pick.
                </div>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
                  {avatars.map((av) => {
                    const isActive = selectedAvatar === av.url;
                    return (
                      <button
                        key={av.url}
                        type="button"
                        onClick={() => handleSelectDefaultAvatar(av.url)}
                        title={av.name}
                        className={`aspect-square rounded-2xl overflow-hidden border-2 transition-all cursor-pointer p-0.5 ${
                          isActive
                            ? "border-primary ring-2 ring-primary/30 scale-105"
                            : "border-border hover:border-secondary"
                        }`}
                      >
                        <img
                          src={av.url}
                          alt={av.name}
                          className="w-full h-full object-cover rounded-xl"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Profile & Password Form */}
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 p-6 rounded-3xl bg-surface border border-border/80 shadow-2xs space-y-5"
          >
            <h2 className="text-base font-extrabold text-foreground">Account Details</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground outline-hidden focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground outline-hidden focus:border-primary"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="e.g. +44 7700 900077"
                  className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground placeholder:text-muted/60 outline-hidden focus:border-primary"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  School
                </label>
                <RoundedDropdown
                  value={schoolId}
                  onChange={setSchoolId}
                  placeholder="Select your school (optional)"
                  options={[
                    { value: "", label: "Independent / No School" },
                    ...schoolsList.map((s) => ({
                      value: s.id,
                      label: s.city ? `${s.name} (${s.city})` : s.name,
                    })),
                  ]}
                />
              </div>
            </div>

            {isTeacher && teacherCode && (
              <div className="p-3.5 rounded-2xl bg-secondary-light/60 border border-secondary/10 flex items-center justify-between text-xs">
                <span className="font-bold text-muted">Teacher Code:</span>
                <span className="font-mono font-extrabold text-secondary">{teacherCode}</span>
              </div>
            )}

            <div className="pt-3 border-t border-border/60 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                Change Password (Optional)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground outline-hidden focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min. 6 characters"
                    className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground outline-hidden focus:border-primary"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold shadow-md transition-all cursor-pointer flex items-center gap-2"
              >
                {isSaving ? <CatLoader inline size="sm" text="Saving..." /> : <span>Save Changes</span>}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
