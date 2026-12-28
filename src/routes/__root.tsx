import { TvMode } from "@/components/TvMode";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";

import filmIntro from "@/film-intro.js?raw";
import reelSource from "@/assets/playhub-logo-green.png";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { PlayerProvider } from "../components/player/PlayerProvider";
import { AuthProvider } from "../hooks/use-auth";
import { Toaster } from "../components/ui/sonner";
import { supabase } from "../integrations/supabase/client";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "google-site-verification", content: "1tFbsxRIJA-ylId9SXFPc--zQdaaZ5EIabJxbx5waME" },
      { title: "PlayHub — Movie Discovery, TV Shows & Release Calendar" },
      {
        name: "description",
        content:
          "Explore movies and TV shows on PlayHub with community ratings, title details, streaming options, and an upcoming movie release calendar.",
      },
      { name: "author", content: "PlayHub" },
      { property: "og:title", content: "PlayHub — Movie Discovery, TV Shows & Release Calendar" },
      {
        property: "og:description",
        content:
          "Explore movies and TV shows on PlayHub with community ratings, title details, streaming options, and an upcoming movie release calendar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "PlayHub — Movie Discovery, TV Shows & Release Calendar" },
      {
        name: "twitter:description",
        content:
          "Explore movies and TV shows on PlayHub with community ratings, title details, streaming options, and an upcoming movie release calendar.",
      },
    ],
    links: [
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "preconnect", href: "https://image.tmdb.org" },
      { rel: "dns-prefetch", href: "https://vidbolt.st" },
      { rel: "dns-prefetch", href: "https://vidora.ac" },
      ...["space-grotesk", "dm-sans"].map((name) => ({
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href: "/fonts/" + name + ".woff2",
        crossOrigin: "anonymous" as const,
      })),
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {/* Run during HTML parsing. The native app has its own cover and router
            transitions never replay this opening. */}
        <canvas
          id="film-intro"
          data-mark={reelSource}
          aria-hidden="true"
          suppressHydrationWarning
        />
        <script dangerouslySetInnerHTML={{ __html: filmIntro }} />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const account = useRef<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    // Android waits for hydration and the first usable page before fading its cover.
    document.documentElement.setAttribute("data-playhub-ready", "");
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const next = session?.user.id ?? null;
      if (event === "SIGNED_IN" && account.current === next) return;
      account.current = next;
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (next) void queryClient.invalidateQueries({ queryKey: ["profile-stats", next] });
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TvMode>
          <PlayerProvider>
            {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
            <Outlet />
          </PlayerProvider>
        </TvMode>
        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}
