import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useAuth } from "@/hooks/use-auth";
import { oauthReturnPath } from "@/lib/oauth-return-path";

const searchSchema = z.object({
  redirect: z.string().optional(),
});

export const Route = createFileRoute("/auth")({
  staticData: { sitemap: false },
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Sign in — PlayHub" },
      {
        name: "description",
        content: "Sign in to rate movies and shows with a genuine, verified vote.",
      },
      { property: "og:title", content: "Sign in — PlayHub" },
      {
        property: "og:description",
        content: "Sign in to rate movies and shows with a genuine, verified vote.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { redirect } = Route.useSearch();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [retryAt, setRetryAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!retryAt || !pendingEmail) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) setRetryAt(0);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [retryAt, pendingEmail]);

  // Only same-origin paths are allowed as a post-sign-in destination.
  const target = oauthReturnPath(redirect);
  const absoluteTarget = () => new URL(target, window.location.origin).href;

  useEffect(() => {
    // Full paths (with query) such as the app-connection page need a hard navigation.
    if (user && target !== "/" && target.includes("?")) window.location.assign(target);
  }, [user, target]);

  useEffect(() => {
    if (user && !target.includes("?")) navigate({ to: target });
  }, [user, target, navigate]);

  function cooldown() {
    setRetryAt(Date.now() + 60_000);
    setRemaining(60);
  }

  const resend = async () => {
    if (busy || !pendingEmail || retryAt > Date.now()) return;
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: pendingEmail,
        options: { emailRedirectTo: absoluteTarget() },
      });
      if (error) {
        if (error.status === 429) cooldown();
        throw error;
      }
      cooldown();
      setNotice("Request accepted. If verification is pending, check your inbox and spam folder.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn’t request a new link. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const address = email.trim();
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: address,
          password,
          options: { emailRedirectTo: absoluteTarget() },
        });
        if (error) throw error;
        setPassword("");
        if (!data.session) {
          // A duplicate signup can return a masked user. Don't claim mail was delivered.
          setPendingEmail(address);
          setNotice("");
          cooldown();
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error?.code === "email_not_confirmed") {
          setPendingEmail(address);
          setPassword("");
          setNotice("This email still needs verification. You can request a fresh link below.");
          return;
        }
        if (error) throw error;
        toast.success("Welcome back!");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  // The app handles email and password in its WebView. Browser sign-in
  // keeps both choices. Auth is still restoring during server rendering.
  const app =
    typeof window !== "undefined" &&
    (/PlayHub(?:App|TV)\//i.test(navigator.userAgent) ||
      window.matchMedia("(display-mode: standalone)").matches);

  const google = async () => {
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: absoluteTarget(),
    });
    if (result.error) {
      toast.error(result.error.message);
      return;
    }
    // On success the browser heads to Google, or the session is already set
    // and the effect above routes the user to their intended destination.
  };

  if (loading || user) {
    return (
      <div className="grid min-h-screen place-items-center bg-background" role="status">
        <BrandLogo className="w-44" />
        <span className="sr-only">Restoring your session</span>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl glass p-8 shadow-card">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2">
          <BrandLogo className="w-56 max-w-full" />
        </Link>

        {pendingEmail ? (
          <div className="space-y-4 text-center">
            <h1 className="text-2xl font-bold">Check your email</h1>
            <p className="break-words text-sm text-muted-foreground">
              For a new account, open the verification link sent to{" "}
              <strong className="text-foreground">{pendingEmail}</strong>. Then return here and sign
              in. Check spam if it’s missing.
            </p>
            <p className="text-sm text-muted-foreground">
              Already verified? Sign in instead. If you joined with Google, open Profile on the
              website to set an app password.
            </p>
            {notice && (
              <p role="status" className="text-sm">
                {notice}
              </p>
            )}
            <button
              type="button"
              disabled={busy || remaining > 0}
              onClick={resend}
              className="min-h-11 w-full rounded-full border border-border text-sm font-semibold disabled:opacity-60"
            >
              {busy
                ? "Requesting…"
                : remaining > 0
                  ? "Resend in " + remaining + "s"
                  : "Resend verification email"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setMode("login");
                setPendingEmail("");
                setNotice("");
              }}
              className="min-h-11 w-full rounded-full bg-gradient-primary font-semibold text-primary-foreground"
            >
              Back to sign in
            </button>
          </div>
        ) : (
          <>
            <h1 className="text-center text-2xl font-bold text-foreground">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h1>
            <p className="mt-1 text-center text-sm text-muted-foreground">
              Sign in so every rating stays genuine.
            </p>

            {!app && (
              <>
                <button
                  onClick={google}
                  type="button"
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
                >
                  Continue with Google
                </button>

                <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" /> or{" "}
                  <span className="h-px flex-1 bg-border" />
                </div>
              </>
            )}
            <form onSubmit={submit} className={app ? "mt-6 space-y-3" : "space-y-3"}>
              <input
                type="email"
                autoComplete="email"
                disabled={busy}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <input
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                disabled={busy}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-full bg-gradient-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.02] disabled:opacity-60"
              >
                {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Sign up"}
              </button>
            </form>

            <p className="mt-4 text-center text-sm text-muted-foreground">
              {mode === "login" ? "New here?" : "Already have an account?"}{" "}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPassword("");
                  setMode(mode === "login" ? "signup" : "login");
                }}
                className="font-semibold text-primary hover:underline"
              >
                {mode === "login" ? "Create an account" : "Sign in"}
              </button>
            </p>
            {app && mode === "login" && (
              <p className="mt-4 text-center text-xs text-muted-foreground">
                Joined with Google? Sign in on the website and open Profile to set your app
                password.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
