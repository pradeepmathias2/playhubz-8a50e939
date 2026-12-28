import { TvContext } from "@/hooks/use-tv-mode";
import { useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isTelevision, neighbor, remoteKey, type Direction } from "@/lib/tv-navigation";

const preference = "playhub:tv";

export function TvMode({ children }: { children: ReactNode }) {
  const [requested, setRequested] = useState(false);
  const [wide, setWide] = useState(false);
  const enabled = requested && wide;
  const router = useRouter();

  useEffect(() => {
    const override = new URLSearchParams(location.search).get("tv");
    let mode = isTelevision(navigator.userAgent);
    try {
      const saved = localStorage.getItem(preference);
      if (saved !== null) mode = saved === "1";
    } catch {
      /* Storage may be disabled in a TV browser. */
    }
    if (override === "0" || override === "1") mode = override === "1";
    setRequested(mode);
    const screen = matchMedia("(min-width: 768px)");
    const resize = () => setWide(screen.matches || /PlayHubTV\//.test(navigator.userAgent));
    resize();
    screen.addEventListener?.("change", resize);
    return () => screen.removeEventListener?.("change", resize);
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-tv", enabled);
    return () => document.documentElement.removeAttribute("data-tv");
  }, [enabled]);

  function toggle() {
    try {
      localStorage.setItem(preference, enabled ? "0" : "1");
    } catch {
      /* Keep the choice for this session. */
    }
    const url = new URL(location.href);
    if (url.searchParams.has("tv")) {
      url.searchParams.delete("tv");
      router.history.replace(url.pathname + url.search + url.hash, router.history.location.state);
    }
    setRequested(!enabled);
  }

  return (
    <TvContext.Provider value={{ enabled, toggle }}>
      {children}
      {enabled && <RemoteNavigation />}
    </TvContext.Provider>
  );
}

const controls = "a[href],button,input,select,textarea,iframe,video[controls],[tabindex]";
const modal = 'dialog[open], [role="dialog"], [role="alertdialog"]';

function focusTarget(el: HTMLElement) {
  el.focus({ preventScroll: true });
  if (el.closest("header")) return;
  if (el.closest(".tv-hero")) {
    window.scrollTo(0, 0);
    return;
  }
  const track = el.closest(".catalog-track");
  const row = track?.closest("section");
  if (row) row.scrollIntoView({ block: "nearest" });
  const card = el.closest(".catalog-track > *") ?? el;
  card.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// Shelf order is already known. Avoid measuring the entire page, forcing
// offscreen layouts or waiting for a scroll animation to accept another key.
function tileAction(card: Element | null) {
  if (!card) return null;
  return card instanceof HTMLAnchorElement
    ? card
    : card.querySelector<HTMLElement>(
        ".resume-card [data-start-playback],a[href]:not([data-tv-skip])",
      );
}

function shelfNavigator() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let vertical = 0;
  const cancel = () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(vertical);
  };
  // Scroll the window only. Native smooth scrollIntoView queues competing
  // animations for both the row and the page on some TV WebViews.
  function follow(row: Element, down: boolean) {
    cancelAnimationFrame(vertical);
    const box = row.getBoundingClientRect();
    const header = document.querySelector("header")?.offsetHeight ?? 0;
    const start = window.scrollY;
    const center = Math.max(header, (innerHeight + header - box.height) / 2);
    const distance = box.top - center;
    const delta = down ? Math.max(0, distance) : Math.min(0, distance);
    if (Math.abs(delta) < 1) return;
    const end = start + delta;
    if (reduced.matches || Math.abs(delta) > innerHeight) {
      window.scrollTo(0, end);
      return;
    }
    const at = performance.now();
    const slide = (time: number) => {
      // A frame's timestamp may precede the key handler within the same
      // refresh interval. Never unwind the first movement in that frame.
      const left = Math.max(0, 1 - Math.max(7, time - at) / 108);
      window.scrollTo(0, end - delta * left ** 3);
      if (left > 0) vertical = requestAnimationFrame(slide);
    };
    slide(at + 7);
  }
  function focus(card: Element) {
    const target = tileAction(card);
    const track = card.parentElement;
    if (!target || !track) return;
    target.focus({ preventScroll: true });
    // A burst of repeat events needs just one layout read per painted frame.
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!card.isConnected) return;
      const bounds = card.getBoundingClientRect();
      const edge = innerWidth * 0.05;
      const delta = Math.min(0, bounds.left - edge) + Math.max(0, bounds.right - innerWidth + edge);
      if (Math.abs(delta) < 1) return;
      const start = track.scrollLeft;
      const end = start + delta;
      if (reduced.matches || Math.abs(delta) > innerWidth * 0.28) {
        track.scrollLeft = end;
        return;
      }
      const at = performance.now();
      const slide = (time: number) => {
        const left = Math.max(0, 1 - Math.max(8, time - at) / 122);
        track.scrollLeft = end - delta * left * left * left;
        if (left > 0) frame = requestAnimationFrame(slide);
      };
      slide(at + 8);
    });
  }
  function step(key: Direction, current: Element | null) {
    const card = current?.closest(".catalog-track > *");
    if (!card) {
      if (key === "ArrowDown" && current?.closest(".tv-hero")) {
        const first = document.querySelector(".home-rows .catalog-track > :first-child");
        const section = first?.closest("section");
        if (first && section && tileAction(first)) {
          focus(first);
          follow(section, true);
          return true;
        }
      }
      return false;
    }
    if (key === "ArrowLeft" || key === "ArrowRight") {
      const next = key === "ArrowLeft" ? card.previousElementSibling : card.nextElementSibling;
      if (next) focus(next);
      return true;
    }
    const row = card.closest(".home-rows > section");
    if (!row) return false;
    const down = key === "ArrowDown";
    let adjacent = down ? row.nextElementSibling : row.previousElementSibling;
    while (adjacent?.matches("section") && !adjacent.querySelector(".catalog-track")) {
      adjacent = down ? adjacent.nextElementSibling : adjacent.previousElementSibling;
    }
    const track = adjacent?.querySelector(".catalog-track");
    if (!track || !adjacent) {
      if (!down) {
        const hero = document.querySelector<HTMLElement>(".tv-hero [data-tv-initial]");
        if (hero) {
          cancel();
          focusTarget(hero);
          return true;
        }
      }
      // Never fall through to an unrelated footer link while waiting for a shelf.
      return down && !!row.nextElementSibling?.matches("[aria-hidden=true],section");
    }
    const here = card.getBoundingClientRect();
    const x = Math.min(innerWidth, Math.max(0, here.left + here.width / 2));
    let distance = Infinity;
    let best: Element | undefined;
    for (const item of track.children) {
      const rect = item.getBoundingClientRect();
      if (rect.width === 0 || rect.right < 0) continue;
      const diff = Math.abs(rect.left + rect.width / 2 - x);
      if (diff > distance) break;
      distance = diff;
      best = item;
    }
    if (!best) return false;
    focus(best);
    follow(adjacent, down);
    return true;
  }
  return { step, cancel };
}

function move(key: Direction, scope: ParentNode) {
  const current = document.activeElement;
  const horizontal = key === "ArrowRight" || key === "ArrowLeft";
  // The full-size frame lies behind the toolbar, so it overlaps all three buttons.
  const toolbar = current?.closest(".player-toolbar");
  const prompt = scope.querySelector<HTMLElement>("[data-next-episode]");
  if (prompt && (current === prompt || current === prompt.nextElementSibling)) {
    if (key === "ArrowUp")
      scope.querySelector<HTMLElement>(".player-toolbar button")?.focus({ preventScroll: true });
    else if (key === "ArrowRight")
      (prompt.nextElementSibling as HTMLElement)?.focus({ preventScroll: true });
    else prompt.focus({ preventScroll: true });
    return;
  }
  if (toolbar && key === "ArrowDown") {
    const retry = scope.querySelector<HTMLButtonElement>(
      '[role="status"] button,[data-player-fallback]',
    );
    (prompt ?? retry ?? scope.querySelector<HTMLIFrameElement>("#player-iframe"))?.focus({
      preventScroll: true,
    });
    return;
  }
  const region =
    (horizontal && (toolbar || current?.closest(".catalog-track,header,.tv-hero"))) || scope;
  const targets = [];
  const header = document.querySelector("header");
  for (const el of region.querySelectorAll<HTMLElement>(controls)) {
    if (
      el.tabIndex < 0 ||
      el.matches(":disabled") ||
      el.closest('[inert],[aria-hidden="true"],[data-tv-skip]')
    )
      continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2 || getComputedStyle(el).visibility === "hidden") continue;
    // Keep the sticky bar above the whole document, including scrolled-off shelves.
    const y = rect.top + rect.height / 2 - (header?.contains(el) ? window.scrollY : 0);
    targets.push({ el, x: rect.left + rect.width / 2, y, height: rect.height });
  }
  const from = targets.find((t) => t.el === current);
  const next = from ? neighbor(from, targets, key, innerWidth) : targets[0];
  if (next) focusTarget(next.el);
}

function RemoteNavigation() {
  const router = useRouter();
  const page = useLocation({ select: (loc) => loc.state.__TSR_key ?? loc.href });
  const positions = useRef(new Map<string, { href: string; index: number }>());

  useEffect(() => {
    const last = positions.current.get(page);
    const shelf = shelfNavigator();
    // Wait for the new route's content if it first renders a loading skeleton.
    // Stop as soon as the viewer moves or a modal takes focus.
    let frame = 0;
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(restore);
    });
    function stop() {
      observer.disconnect();
      cancelAnimationFrame(frame);
    }
    function restore() {
      frame = 0;
      if (document.querySelector(modal)) return stop();
      if (document.querySelector(".home-opening")) return;
      const previous = last && matchingLinks(last.href)[last.index];
      const initial =
        previous ||
        document.querySelector<HTMLElement>("[data-tv-initial]:enabled") ||
        document.querySelector<HTMLElement>(
          ".theatre-controls button:enabled, main .poster-grid a, main .premiere-ticket, main input:not([type=hidden],[type=file]), main a[href], main button:enabled, form:not(header form) input:not([type=hidden],[type=file])",
        );
      if (initial) {
        stop();
        focusTarget(initial);
      } else if (document.activeElement === document.body) {
        document
          .querySelector<HTMLElement>('header a[aria-current="page"], header nav a[href]')
          ?.focus({ preventScroll: true });
      }
    }
    const matchingLinks = (href: string) =>
      Array.from(document.links).filter((a) => a.href === href && a.clientWidth);
    observer.observe(document.body, { childList: true, subtree: true });
    frame = requestAnimationFrame(restore);
    const timeout = setTimeout(stop, 5000);
    window.addEventListener("pointerdown", stop, true);

    function remember(event: MouseEvent) {
      const link = event.target instanceof Element && event.target.closest("a");
      if (!(link instanceof HTMLAnchorElement) || link.closest("header")) return;
      const saved = positions.current;
      if (saved.size >= 30) saved.delete(saved.keys().next().value!);
      saved.set(page, { href: link.href, index: matchingLinks(link.href).indexOf(link) });
    }

    function onKey(event: KeyboardEvent) {
      stop();
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.isComposing
      )
        return;
      const key = remoteKey(event.key, event.keyCode);
      const el = document.activeElement;
      const editing = el?.matches("textarea,input,[contenteditable=true]");
      const dialog = document.querySelector("dialog[open]") ?? document.querySelector(modal);
      const popup = el?.closest('[role="listbox"], [role="menu"]');
      const back =
        key === "Escape" ||
        key === "GoBack" ||
        key === "BrowserBack" ||
        (key === "Backspace" && !editing);
      if (back) {
        if (dialog || popup || editing) {
          if (key === "Escape") return; // let the native dialog / app close itself
          event.preventDefault();
          if (dialog instanceof HTMLDialogElement) dialog.close();
          else if (editing && el instanceof HTMLElement) el.blur();
          else
            (el ?? window).dispatchEvent(
              new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
            );
        } else if (location.pathname !== "/") {
          event.preventDefault();
          if (router.history.canGoBack()) router.history.back();
          else void router.navigate({ to: "/" });
        }
        return;
      }
      if (dialog?.hasAttribute("data-player-idle") && !dialog.hasAttribute("data-episode-prompt"))
        return;
      if (popup || el?.matches("select,video")) return;
      if (key === "Select" && el instanceof HTMLElement) {
        event.preventDefault();
        if (!event.repeat) {
          if (el instanceof HTMLInputElement) el.form?.requestSubmit();
          else el.click();
        }
        return;
      }
      if (!["ArrowUp", "ArrowDown", "ArrowRight", "ArrowLeft"].includes(key)) return;
      if (
        editing &&
        (key === "ArrowLeft" ||
          key === "ArrowRight" ||
          el?.matches("textarea, [role=combobox][aria-expanded=true]"))
      )
        return;
      event.preventDefault();
      if (!dialog && shelf.step(key as Direction, el)) return;
      shelf.cancel();
      move(key as Direction, dialog ?? document);
    }
    document.addEventListener("click", remember, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      stop();
      clearTimeout(timeout);
      shelf.cancel();
      window.removeEventListener("pointerdown", stop, true);
      document.removeEventListener("click", remember, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [router, page]);
  return null;
}
