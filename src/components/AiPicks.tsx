import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles, Send, Loader2 } from "lucide-react";
import { getAiPicks, type AiPicksResult } from "@/lib/tmdb.functions";
import { MovieCard } from "./MovieCard";

const CHIPS = ["Feel-good", "Mind-bending", "Friends on an adventure", "Edge-of-seat thriller"];

export function AiPicks() {
  const fetchPicks = useServerFn(getAiPicks);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiPicksResult | null>(null);

  const run = async (text: string) => {
    const q = text.trim();
    if (q.length < 2 || loading) return;
    setPrompt(q);
    setLoading(true);
    try {
      setResult(await fetchPicks({ data: { prompt: q } }));
    } catch {
      setResult({ items: [], error: "Couldn't get AI picks. Try again." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="px-4 py-4 md:px-8">
      <form
        onSubmit={(e) => { e.preventDefault(); run(prompt); }}
        className="flex items-center gap-2 rounded-2xl glass px-4 py-2"
      >
        <Sparkles className="h-5 w-5 shrink-0 text-primary" />
        <input
          value={prompt}
          maxLength={200}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe what you're in the mood for…"
          aria-label="Describe what you want to watch"
          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none md:text-base"
        />
        <button
          type="submit"
          disabled={loading}
          aria-label="Get AI picks"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-primary text-primary-foreground shadow-glow disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => run(c)}
            disabled={loading}
            className="rounded-full glass px-3 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
          >
            {c}
          </button>
        ))}
      </div>

      {result?.error && <p role="status" className="mt-4 text-sm text-muted-foreground">{result.error}</p>}
      {result && result.items.length > 0 && (
        <div className="mt-4">
          <h2 className="mb-3 text-lg font-bold text-foreground md:text-xl">AI Picks for you</h2>
          <div className="scrollbar-hide -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:-mx-8 md:px-8">
            {result.items.map((item) => (
              <div key={`${item.mediaType}-${item.id}`} className="flex w-[150px] shrink-0 flex-col gap-1 md:w-[180px]">
                <MovieCard item={item} />
                <p className="line-clamp-2 text-xs text-muted-foreground">{item.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
