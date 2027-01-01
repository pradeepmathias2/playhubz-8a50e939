import { useTvMode } from "@/hooks/use-tv-mode";
import { Link, useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cachedMatches } from "@/lib/search-cache";
import {
  Search,
  Loader2,
  Bookmark,
  User as UserIcon,
  House,
  CalendarDays,
  Clapperboard,
  Tv,
  Minimize2,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { AccountAvatar } from "@/components/AccountAvatar";
import { useAuth } from "@/hooks/use-auth";
import { searchContent } from "@/lib/tmdb.functions";
import { posterUrl, yearOf, type TmdbItem } from "@/lib/tmdb";
import { timeQuery } from "@/lib/activity";
import { loadStats } from "@/lib/profile-stats";

const pages = [
  { to: "/", label: "Home", icon: House },
  { to: "/upcoming", label: "Upcoming", icon: CalendarDays },
  { to: "/theatre", label: "Theatre", icon: Clapperboard },
  { to: "/watchlist", label: "Watchlist", icon: Bookmark },
] as const;

function SiteLinks({ mobile = false }: { mobile?: boolean }) {
  return (
    <nav
      aria-label="Main"
      className={mobile ? "mobile-nav lg:hidden" : "hidden items-center gap-7 lg:flex"}
    >
      {pages.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: true, includeSearch: false }}
          className={
            mobile
              ? "flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-zinc-400 aria-[current=page]:text-primary"
              : "relative py-3 text-sm font-semibold text-zinc-300 transition-colors hover:text-white aria-[current=page]:text-white aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-1/4 aria-[current=page]:after:bottom-1 aria-[current=page]:after:h-0.5 aria-[current=page]:after:rounded-full aria-[current=page]:after:bg-primary"
          }
        >
          {mobile && <Icon className="size-5" />}
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function Navbar() {
  const { enabled: tv, toggle } = useTvMode();
  const searchButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (tv && open) input.current?.focus();
  }, [tv, open]);
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const router = useRouter();
  const returnPath = useLocation({
    select: (location) =>
      location.pathname === "/search" ? location.pathname + location.searchStr : location.pathname,
  });
  const qc = useQueryClient();

  const warmProfile = () => {
    if (!user) return;
    void qc.prefetchQuery(timeQuery(user.id));
    void qc.prefetchQuery({
      queryKey: ["profile-stats", user.id],
      queryFn: () => loadStats(user.id),
      staleTime: 10000,
    });
  };
  const [active, setActive] = useState(-1);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 85);
    return () => window.clearTimeout(t);
  }, [query]);
  const { data: live, isFetching } = useQuery({
    queryKey: ["search-quick", debounced],
    queryFn: ({ signal }) => searchContent({ signal, data: { query: debounced, quick: true } }),
    enabled: open && debounced.length >= 2 && debounced === query.trim(),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const typed = query.trim();
  // Paint the keystroke first; fuzzy ranking may scan hundreds of cached titles.
  const rankingText = useDeferredValue(typed);
  const suggestions = useMemo(
    () => (open ? cachedMatches(qc, rankingText, rankingText === debounced ? live?.results : undefined) : []),
    [rankingText, debounced, live, open, qc],
  );
  useEffect(() => setActive(-1), [typed, open]);
  useEffect(() => {
    if (active >= 0) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const openItem = (s: TmdbItem) => {
    input.current?.blur();
    setOpen(false);
    setQuery("");
    navigate({
      to: "/title/$mediaType/$id",
      state: { titlePreview: s },
      params: { mediaType: s.mediaType, id: String(s.id) },
    });
  };

  // Warm route code during idle time without running unrelated catalog queries.
  useEffect(() => {
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection;
    if (connection?.saveData || connection?.effectiveType?.includes("2g")) return;
    // Give the first artwork and hydration priority over speculative route code.
    const pending = ["/title/$mediaType/$id", "/upcoming", "/watchlist", "/search"] as const;
    let index = 0;
    let idle = 0;
    let timer = 0;
    const warm = () => {
      const route = router.routesById[pending[index++]];
      if (route) void router.loadRouteChunk(route)?.catch(() => undefined);
      if (index < pending.length) timer = window.setTimeout(schedule, 180);
    };
    const schedule = () => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(warm);
      else warm();
    };
    timer = window.setTimeout(schedule, 850);
    return () => {
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [router]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    const onShortcut = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input,textarea,select,[contenteditable=true]")
      )
        return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      if (tv) setOpen(true);
      else input.current?.focus();
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onShortcut);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onShortcut);
    };
  }, [tv]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (active >= 0 && suggestions[active]) return openItem(suggestions[active]);
    const q = query.trim();
    setOpen(false);
    input.current?.blur();
    if (q) navigate({ to: "/search", search: { q } });
  };

  return (
    <>
      <header
        data-searching={(tv && open) || undefined}
        className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${scrolled ? "border-b border-white/10 bg-black/90 backdrop-blur-lg" : "bg-gradient-to-b from-black/85 to-transparent"}`}
      >
        <div className="page-width flex h-16 items-center gap-3 md:h-20 md:gap-5 xl:gap-8">
          <Link
            to="/"
            tabIndex={tv ? -1 : undefined}
            aria-label="PlayHub home"
            className={open ? "hidden lg:block" : "shrink-0"}
          >
            <BrandLogo className="w-28 sm:w-36 lg:w-40" />
          </Link>
          <SiteLinks />
          {tv && (
            <button
              type="button"
              ref={searchButton}
              hidden={open}
              className="tv-search ml-auto items-center gap-2 rounded-full bg-white/10 px-4 py-2.5 font-semibold"
              onClick={() => setOpen(true)}
            >
              <Search className="size-5" /> Search
            </button>
          )}
          <form
            hidden={tv && !open}
            role="search"
            onSubmit={submit}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setOpen(false);
                if (tv && !event.relatedTarget)
                  requestAnimationFrame(() => searchButton.current?.focus());
              }
            }}
            className={`relative ml-auto flex min-w-0 items-center gap-2 ${open ? "flex-1" : "w-44 sm:w-72"} lg:max-w-72`}
          >
            <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-white/20 bg-black/40 px-3 text-zinc-300 backdrop-blur-md transition-colors focus-within:border-primary/70 focus-within:bg-black/90 sm:px-4">
              <Search className="size-4 shrink-0" />
              <input
                ref={input}
                value={query}
                onChange={(e) => {
                  setActive(-1);
                  setQuery(e.target.value);
                  setOpen(true);
                }}
                onFocus={() => setOpen(true)}
                onKeyDown={(e) => {
                  if (e.defaultPrevented) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActive((a) => Math.min(a + 1, suggestions.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive((a) => Math.max(a - 1, -1));
                  } else if (e.key === "Escape") e.currentTarget.blur();
                }}
                placeholder={open ? "Movies and TV shows" : "Search"}
                aria-label="Search movies and shows"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open && suggestions.length > 0}
                aria-controls={open && suggestions.length ? "search-suggestions" : undefined}
                aria-activedescendant={
                  open && suggestions[active] ? `suggestion-${active}` : undefined
                }
                maxLength={120}
                enterKeyHint="search"
                className="w-full min-w-0 bg-transparent text-base text-foreground placeholder:text-zinc-300 focus:outline-none md:text-sm"
              />
              {isFetching && typed.length >= 2 && (
                <Loader2 className="size-4 shrink-0 animate-spin" />
              )}
              {!open && (
                <kbd className="hidden rounded border border-white/25 px-1.5 text-xs lg:block">
                  /
                </kbd>
              )}
            </label>
            {open && (
              <button
                type="button"
                className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10"
                aria-label="Close search"
                onClick={() => {
                  setOpen(false);
                  setQuery("");
                  input.current?.blur();
                  if (tv) requestAnimationFrame(() => searchButton.current?.focus());
                }}
              >
                <X className="size-5" />
              </button>
            )}
            {open && suggestions.length > 0 && (
              <ul
                ref={list}
                id="search-suggestions"
                role="listbox"
                aria-label="Suggested titles"
                onMouseDown={(e) => e.preventDefault()}
                className="absolute right-0 top-full mt-2 max-h-[60dvh] w-full overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl lg:w-80"
              >
                {suggestions.map((s, i) => (
                  <li role="presentation" key={`${s.mediaType}-${s.id}`}>
                    <Link
                      role="option"
                      id={`suggestion-${i}`}
                      aria-selected={i === active}
                      tabIndex={-1}
                      to="/title/$mediaType/$id"
                      params={{ mediaType: s.mediaType, id: String(s.id) }}
                      onClick={(e) => {
                        e.preventDefault();
                        openItem(s);
                      }}
                      className={`flex items-center gap-3 px-3 py-2 text-sm text-foreground hover:bg-accent ${i === active ? "bg-accent" : ""}`}
                    >
                      {s.posterPath ? (
                        <img
                          src={posterUrl(s.posterPath, "w92") ?? ""}
                          alt=""
                          className="h-12 w-8 rounded object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <span className="h-12 w-8 rounded bg-muted" />
                      )}
                      <span className="min-w-0 flex-1 truncate">{s.title}</span>
                      <span className="text-xs text-muted-foreground">{yearOf(s.releaseDate)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <div className={open ? "hidden lg:block" : "shrink-0"}>
            {loading ? (
              <div aria-hidden className="size-9 rounded-full bg-white/10" />
            ) : user ? (
              <Link
                to="/profile"
                aria-label="My profile"
                title="My profile"
                onMouseEnter={warmProfile}
                onTouchStart={warmProfile}
                onFocus={warmProfile}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-primary font-display text-sm font-bold uppercase text-primary-foreground shadow-glow transition-transform hover:scale-105"
              >
                <AccountAvatar userId={user.id} email={user.email ?? ""} />
              </Link>
            ) : (
              <Link
                to="/auth"
                search={{ redirect: returnPath }}
                aria-label="Sign in"
                className="flex size-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground transition-colors hover:bg-white sm:w-auto sm:px-5"
              >
                <UserIcon className="size-5 sm:hidden" />
                <span className="hidden sm:inline">Sign in</span>
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={toggle}
            aria-pressed={tv}
            aria-label={tv ? "Exit TV mode" : "TV mode"}
            title={tv ? "Exit TV mode" : "Use TV mode with a remote or arrow keys"}
            className="tv-switch hidden shrink-0 items-center gap-2 rounded-full bg-white/10 p-2.5 text-sm font-semibold hover:bg-white/20 md:flex"
          >
            {tv ? (
              <>
                <Minimize2 className="size-5" /> Exit TV
              </>
            ) : (
              <Tv className="size-5" />
            )}
          </button>
        </div>
      </header>
      <SiteLinks mobile />
    </>
  );
}
