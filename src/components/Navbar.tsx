import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Search, Play, Bookmark, User as UserIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const router = useRouter();

  // Warm the other pages once the browser is idle so switching feels instant.
  useEffect(() => {
    const warm = () => {
      void router.preloadRoute({ to: "/upcoming" }).catch(() => undefined);
      void router.preloadRoute({ to: "/watchlist" }).catch(() => undefined);
      void router.preloadRoute({ to: "/" }).catch(() => undefined);
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const id = w.requestIdleCallback ? w.requestIdleCallback(warm) : window.setTimeout(warm, 1500);
    return () => { if (!w.requestIdleCallback) window.clearTimeout(id); };
  }, [router]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q) navigate({ to: "/search", search: { q } });
  };

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled ? "glass" : "bg-gradient-to-b from-black/80 to-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-3 md:gap-6 md:px-8">
        <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="PlayHub home">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-primary shadow-glow">
            <Play className="h-4 w-4 fill-primary-foreground text-primary-foreground" />
          </span>
          <span className="font-display text-xl font-bold tracking-tight text-gradient">PlayHub</span>
        </Link>

        <nav className="flex shrink-0 items-center gap-3 text-sm text-muted-foreground md:gap-5">
          <Link
            to="/upcoming"
            className="transition-colors hover:text-foreground"
            activeProps={{ className: "text-foreground font-medium" }}
          >
            Upcoming
          </Link>
          <Link
            to="/watchlist"
            aria-label="My Watchlist"
            className="flex items-center gap-1 transition-colors hover:text-foreground"
            activeProps={{ className: "text-foreground font-medium" }}
          >
            <Bookmark className="h-4 w-4" />
            <span className="hidden md:inline">Watchlist</span>
          </Link>
        </nav>

        <form onSubmit={submit} className="ml-auto flex min-w-0 items-center">
          <div className="flex min-w-0 items-center gap-2 rounded-full glass px-3 py-1.5">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              aria-label="Search movies and shows"
              className="w-20 min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none sm:w-32 md:w-56"
            />
          </div>
        </form>

        {user ? (
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate({ to: "/" });
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-full glass text-sm text-foreground transition-colors hover:bg-accent md:h-auto md:w-auto md:px-3 md:py-1.5"
            title="Sign out"
            aria-label="Sign out"
          >
            <UserIcon className="h-4 w-4" />
            <span className="hidden md:inline">Sign out</span>
          </button>
        ) : (
          <Link
            to="/auth"
            aria-label="Sign in"
            className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-primary text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-105 md:h-auto md:w-auto md:px-4 md:py-1.5"
          >
            <UserIcon className="h-4 w-4 md:hidden" />
            <span className="hidden md:inline">Sign in</span>
          </Link>
        )}
      </div>
    </header>
  );
}
