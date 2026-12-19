import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { startActivityTracking, flushActivity } from "@/lib/activity";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const user = session?.user ?? null;
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // INITIAL_SESSION is emitted after the SDK has restored or refreshed
    // the saved session. A second startup read can race a login or logout.
    let revision = 0;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      revision++;
      setSession(nextSession);
      setLoading(false);
    });

    // A frozen tab may miss another tab's auth change while in the back/forward cache.
    const restore = async () => {
      const current = ++revision;
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!error && revision === current) setSession(data.session);
      } catch {
        // Keep the active account during transient network failures.
      }
    };
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted) void restore();
    };
    window.addEventListener("pageshow", resume);
    window.addEventListener("online", restore);
    return () => {
      revision++;
      sub.subscription.unsubscribe();
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("online", restore);
    };
  }, []);

  const uidRef = useRef<string | null>(null);
  uidRef.current = user?.id ?? null;
  useEffect(() => startActivityTracking(() => uidRef.current), []);

  const signOut = async () => {
    if (uidRef.current) await flushActivity(uidRef.current);
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
