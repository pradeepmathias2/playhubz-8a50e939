import { useEffect, useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import { ArrowUpRight, Check, Laugh, Meh, Smile } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { getVoteStats, getMyVote, castVote } from "@/lib/votes.functions";
import {
  RATING_LABELS as LABELS,
  RATING_COLORS as COLORS,
  ratingDistribution,
  votePercent,
  type Rating,
} from "@/lib/ratings";

const reactions = { 1: Meh, 2: Smile, 3: Laugh };
const sweep = { duration: 0.8, ease: [0.22, 1, 0.36, 1] as const };
const arc = "M 23 148 A 127 127 0 0 1 277 148";
const number = new Intl.NumberFormat("en-US");

function Percentage({ share, instant }: { share: number; instant: boolean }) {
  const value = useMotionValue(instant ? share : 0);
  const text = useTransform(value, votePercent);
  useEffect(() => {
    const animation = animate(value, share, instant ? { duration: 0 } : sweep);
    return () => animation.stop();
  }, [share, value, instant]);
  return <motion.span>{text}</motion.span>;
}

function VoteArc({
  distribution,
  highlight,
  compact,
  status,
}: {
  distribution: ReturnType<typeof ratingDistribution>;
  highlight: Rating | null;
  compact: boolean;
  status: string | null;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.25 });
  const instant = !!useReducedMotion();
  const reveal = seen || instant;
  const { segments, leaders, total } = distribution;
  const selected = total ? (highlight ?? (leaders.length === 1 ? leaders[0] : null)) : null;
  const featured = selected ?? leaders[0];
  const result = featured ? segments[featured - 1] : null;
  const label = status ?? (selected ? LABELS[selected] : total ? "Tied" : "No votes yet");
  const color = selected ? COLORS[selected] : "var(--primary)";
  const caption = result
    ? `${number.format(result.count)} of ${number.format(total)} ${total === 1 ? "vote" : "votes"}${selected ? "" : " each"}`
    : "";
  const summary = result ? `${label}, ${votePercent(result.share)}, ${caption}` : label;
  return (
    <div
      ref={ref}
      role="img"
      aria-label={`Community rating, ${summary}`}
      className={compact ? "w-16" : "mx-auto w-full max-w-[300px]"}
    >
      <div className="relative">
        <svg
          viewBox="0 0 300 158"
          aria-hidden
          className="block w-full overflow-visible"
          fill="none"
        >
          {!compact &&
            Array.from({ length: 41 }, (_, i) => (
              <path
                key={i}
                d={i % 5 ? "M150 6v3" : "M150 2v7"}
                transform={`rotate(${i * 4.5 - 90} 150 148)`}
                stroke="white"
                strokeOpacity={i % 5 ? 0.22 : 0.55}
                strokeWidth={1.5}
              />
            ))}
          <path d={arc} stroke="white" strokeOpacity={0.08} strokeWidth={18} />
          {segments.map(({ rating, start, share }) => {
            // Trim only the inside edges. A tiny share must survive the separator.
            const gap = Math.min(0.006, share / 4);
            const before = start > 0 ? gap : 0;
            const after = start + share < 1 - Number.EPSILON ? gap : 0;
            const gradient = `${id}-vote-${rating}`;
            return (
              <g key={rating}>
                <defs>
                  <linearGradient id={gradient} x1="0" y1="1" x2="0" y2="0">
                    <stop stopColor={COLORS[rating]} />
                    <stop
                      offset="1"
                      stopColor={`color-mix(in srgb, ${COLORS[rating]} 76%, white)`}
                    />
                  </linearGradient>
                </defs>
                <motion.path
                  d={arc}
                  stroke={`url(#${gradient})`}
                  initial={false}
                  animate={{
                    pathOffset: reveal ? start + before : 0,
                    pathLength: reveal ? share - before - after : 0,
                    strokeWidth: compact ? 24 : highlight === rating ? 22 : 18,
                    opacity:
                      highlight && highlight !== rating && segments[highlight - 1].count ? 0.38 : 1,
                  }}
                  transition={
                    instant
                      ? { duration: 0 }
                      : {
                          ...sweep,
                          opacity: { duration: 0.18 },
                          strokeWidth: { duration: 0.22 },
                        }
                  }
                />
              </g>
            );
          })}
        </svg>
        <div
          aria-hidden
          className={`absolute inset-x-0 bottom-0 flex flex-col items-center justify-end ${compact ? "" : "gap-1"}`}
        >
          {result && (
            <div
              style={{ color: `color-mix(in srgb, ${color} 78%, white)` }}
              className={`font-display font-bold leading-none tracking-tight tabular-nums transition-colors ${compact ? "text-xs" : "text-[clamp(2rem,10vw,2.75rem)]"}`}
            >
              <Percentage share={reveal ? result.share : 0} instant={instant} />
            </div>
          )}
          {!compact && <span className="text-sm font-semibold">{label}</span>}
        </div>
      </div>
      <div
        aria-hidden
        className={
          compact
            ? "mt-0.5 truncate text-center text-[10px] font-semibold"
            : "mt-1 min-h-5 text-center text-sm tabular-nums text-zinc-400"
        }
      >
        {compact ? label : caption}
      </div>
    </div>
  );
}

export function RatingMeter({
  mediaType,
  tmdbId,
  compact = false,
}: {
  mediaType: "movie" | "tv";
  tmdbId: number;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [highlight, setHighlight] = useState<Rating | null>(null);
  const [saving, setSaving] = useState<Rating | null>(null);
  const redirect = `/title/${mediaType}/${tmdbId}`;
  const statsKey = ["vote-stats", mediaType, tmdbId];
  const {
    data: stats,
    isError,
    refetch,
  } = useQuery({
    queryKey: statsKey,
    queryFn: () => getVoteStats({ data: { mediaType, tmdbId } }),
    staleTime: 60_000,
    refetchInterval: compact ? false : 60_000,
  });
  const myVoteKey = ["my-vote", mediaType, tmdbId, user?.id ?? "anon"];
  const { data: myVote } = useQuery({
    queryKey: myVoteKey,
    queryFn: () => getMyVote({ data: { mediaType, tmdbId } }),
    enabled: !!user && !compact,
  });
  const distribution = ratingDistribution(stats?.counts ?? { 1: 0, 2: 0, 3: 0 });
  const status = stats ? null : isError ? "Votes unavailable" : "Loading votes…";
  const meter = (
    <VoteArc distribution={distribution} highlight={highlight} compact={compact} status={status} />
  );
  if (compact) return stats?.total ? meter : null;

  const vote = async (rating: Rating) => {
    if (!user) {
      navigate({ to: "/auth", search: { redirect } });
      return;
    }
    if (saving || rating === myVote?.rating) return;
    setSaving(rating);
    try {
      await castVote({ data: { mediaType, tmdbId, rating } });
      await queryClient.cancelQueries({ queryKey: myVoteKey });
      queryClient.setQueryData(myVoteKey, { rating });
      await queryClient.invalidateQueries({ queryKey: statsKey });
      toast.success(`You rated it "${LABELS[rating]}"`);
    } catch {
      toast.error("Couldn't save your vote. Please try again.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <section
      aria-label="Community Rating"
      className="mt-10 grid items-center gap-6 rounded-3xl border border-white/10 bg-[#0c0c0f] px-4 py-6 sm:px-7 md:grid-cols-2 md:gap-x-10 lg:grid-cols-[1fr_1fr_1.1fr] lg:px-9 lg:py-8"
    >
      <div className="text-center md:col-span-2 lg:col-span-1 lg:text-left">
        <h2 className="text-xl font-bold sm:text-2xl">Community Rating</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          How would you rate this {mediaType === "tv" ? "series" : "movie"}?
        </p>
        <div className="mt-3 text-sm font-semibold" aria-live="polite">
          {isError && !stats ? (
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => void refetch()}
            >
              Retry loading votes
            </button>
          ) : !user ? (
            <Link
              to="/auth"
              search={{ redirect }}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              Sign in to vote <ArrowUpRight className="size-4" />
            </Link>
          ) : saving ? (
            "Saving vote…"
          ) : myVote?.rating ? (
            `You voted ${LABELS[myVote.rating]}`
          ) : (
            "Choose a rating"
          )}
        </div>
      </div>
      {meter}
      <div
        role="group"
        aria-label="Rate this title"
        className="grid grid-cols-3 gap-2 md:grid-cols-1"
      >
        {distribution.segments.map(({ rating, share, count }) => {
          const Icon = reactions[rating];
          const active = myVote?.rating === rating;
          const percent = distribution.total ? votePercent(share) : "—";
          return (
            <button
              key={rating}
              type="button"
              aria-label={`Vote ${LABELS[rating]}`}
              aria-description={
                stats
                  ? `${number.format(count)} ${count === 1 ? "vote" : "votes"}${distribution.total ? `, ${percent}` : ""}`
                  : undefined
              }
              aria-pressed={active}
              disabled={!!saving}
              title={
                stats
                  ? `${LABELS[rating]} · ${number.format(count)} ${count === 1 ? "vote" : "votes"}`
                  : undefined
              }
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setHighlight(rating);
              }}
              onPointerLeave={() => setHighlight(null)}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) setHighlight(rating);
              }}
              onBlur={() => setHighlight(null)}
              onClick={() => void vote(rating)}
              style={{ "--vote": COLORS[rating] } as React.CSSProperties}
              className="vote-option relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border py-3 text-[13px] font-semibold transition-colors disabled:cursor-wait md:flex-row md:justify-start md:gap-3 md:px-4 md:text-sm"
            >
              <Icon className="size-6 text-[var(--vote)]" />
              {LABELS[rating]}
              <span className="tabular-nums text-zinc-300 md:ml-auto">{percent}</span>
              {active && (
                <Check className="absolute right-1.5 top-1.5 size-3.5 text-[var(--vote)] md:static md:size-4" />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
