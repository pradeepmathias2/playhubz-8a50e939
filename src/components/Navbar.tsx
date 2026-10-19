import { Link, useNavigate } from "@tanstack/react-router";
import { Search, Play, LogOut, User as UserIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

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
      <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-6 px-4 md:px-8">
        <Link to="/" className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-primary shadow-glow">
            <Play className="h-4 w-4 fill-primary-foreground text-primary-foreground" />
          </span>
          <span className="font-display text-xl font-bold tracking-tight text-gradient">PlayHub</span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
          <Link to="/" className="transition-colors hover:text-foreground">
            Home
          </Link>
          <Link to="/upcoming" className="transition-colors hover:text-foreground">
            Upcoming
          </Link>
        </nav>

        <form onSubmit={submit} className="ml-auto flex items-center">
          <div className="flex items-center gap-2 rounded-full glass px-3 py-1.5">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search movies, shows…"
              className="w-32 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none md:w-56"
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
            className="flex items-center gap-2 rounded-full glass px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent"
            title="Sign out"
          >
            <UserIcon className="h-4 w-4" />
            <span className="hidden md:inline">Sign out</span>
            <LogOut className="h-4 w-4 md:hidden" />
          </button>
        ) : (
          <Link
            to="/auth"
            className="rounded-full bg-gradient-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-105"
          >
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}
