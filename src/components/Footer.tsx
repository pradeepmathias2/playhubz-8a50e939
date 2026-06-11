export function Footer() {
  return (
    <footer className="mt-12 border-t border-border bg-background px-4 py-10 md:px-8">
      <div className="mx-auto max-w-[1600px]">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div>
            <span className="font-display text-xl font-bold text-gradient">PlayHub</span>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              A premium cinematic streaming experience. Discover movies and shows powered by TMDB.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </div>
        <p className="mt-8 text-xs text-muted-foreground">© {new Date().getFullYear()} PlayHub. All rights reserved.</p>
      </div>
    </footer>
  );
}
