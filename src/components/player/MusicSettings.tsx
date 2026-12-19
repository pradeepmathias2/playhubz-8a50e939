import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

// The HTML audio bootstrap must respect a muted profile before React or auth loads.
export const MUSIC_OFF_KEY = "playhub:music-off";
const pendingKey = (uid: string) => `playhub:music-pending:${uid}`;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // A browser can block storage. The account preference still works.
  }
}

const MusicContext = createContext({
  enabled: true,
  saving: false,
  change: (_on: boolean) => {},
});

export function useMusicSettings() {
  return useContext(MusicContext);
}

export function MusicSettings({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const [draft, setDraft] = useState<{ uid: string; enabled: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const uid = user?.id;
  const saved = user?.user_metadata?.background_music !== false;
  const pending = uid ? read(pendingKey(uid)) : null;
  const enabled = loading
    ? !read(MUSIC_OFF_KEY)
    : !uid
      ? true
      : draft?.uid === uid
        ? draft.enabled
        : pending !== null
          ? pending === "on"
          : saved;

  useEffect(() => {
    if (!loading) write(MUSIC_OFF_KEY, enabled ? null : "1");
  }, [enabled, loading, uid]);

  const change = async (on: boolean) => {
    if (!uid || saving) return;
    setDraft({ uid, enabled: on });
    setSaving(true);
    write(MUSIC_OFF_KEY, on ? null : "1");
    write(pendingKey(uid), on ? "on" : "off");
    try {
      const { error } = await supabase.auth.updateUser({ data: { background_music: on } });
      if (error) throw error;
      write(pendingKey(uid), null);
      setDraft(null);
    } catch {
      toast.error("Music changed here. Couldn’t save it to your account. Try again when online.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <MusicContext.Provider value={{ enabled, saving, change }}>{children}</MusicContext.Provider>
  );
}
