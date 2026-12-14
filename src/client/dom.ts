import { BOTTLES, type BottleId, type PublicPlayer } from "../shared/protocol.ts";

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Everything typed by a person goes through this before it reaches innerHTML. */
export const esc = (value: unknown): string => String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]!);

export const hex = (id: BottleId): string => BOTTLES.find((b) => b.id === id)?.hex ?? "#cfdde3";

export const bottle = (color: BottleId): string =>
  `<svg class="bottle" viewBox="0 0 48 96" aria-hidden="true"><path d="M17 4h14a4 4 0 0 1 4 4v9H13V8a4 4 0 0 1 4-4z" fill="var(--cap,#0d3541)"/><path d="M19 17h10v6H19z" fill="#8fb7c6"/><path d="M15 23h18c6 3 9 8 9 15v44a10 10 0 0 1-10 10H16A10 10 0 0 1 6 82V38c0-7 3-12 9-15z" fill="${hex(color)}"/><path d="M13 42v36" stroke="#fff" stroke-opacity=".6" stroke-width="4" stroke-linecap="round"/></svg>`;

export const chip = (p: PublicPlayer, extra = ""): string =>
  `<span class="pchip${p.connected ? "" : " away"}" style="--c:${hex(p.color)}">${bottle(p.color)}<b>${esc(p.name)}</b>${extra}</span>`;

/** Swaps the markup only when it changed, so inputs and animations survive updates. */
export function painter(el: HTMLElement): (html: string) => boolean {
  let last = "";
  return (html) => {
    if (html === last) return false;
    last = html;
    el.innerHTML = html;
    return true;
  };
}

let toastTimer = 0;
export function toast(message: string): void {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("on"), 3200);
}

/** Countdown driven by "time left", so a phone with a wrong clock still agrees. */
export function countdown(el: HTMLElement): (msLeft: number | null, frozen: boolean) => void {
  let ends: number | null = null;
  let fixed: number | null = null;
  const show = () => {
    const left = fixed ?? (ends === null ? null : ends - performance.now());
    el.hidden = left === null;
    if (left === null) return;
    const seconds = Math.max(0, Math.ceil(left / 1000));
    const text = String(seconds);
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle("low", seconds <= 5 && fixed === null);
  };
  setInterval(show, 200);
  return (msLeft, frozen) => {
    fixed = frozen ? msLeft : null;
    ends = msLeft === null || frozen ? null : performance.now() + msLeft;
    show();
  };
}

export const byScore = (players: PublicPlayer[]): PublicPlayer[] => [...players].sort((a, b) => b.score - a.score);

const ROOM_KEYS = 2 * 60 * 60 * 1000;

/** One small value on this device, stamped so forgetOldRooms can clear it. */
export function store(key: string): { get(): string | null; set(value: string | null): void } {
  // Private browsing can refuse storage. The game still works, minus rejoining.
  return {
    get: () => {
      try { return localStorage.getItem(key)?.split("|")[1] ?? null; } catch { return null; }
    },
    set: (value) => {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, `${Date.now()}|${value}`);
      } catch { /* fine */ }
    },
  };
}

/** Room keys are useless after the room closes, so don't leave them on the device. */
export function forgetOldRooms(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("manna:") && !(Number(localStorage.getItem(key)?.split("|")[0]) > Date.now() - ROOM_KEYS)) localStorage.removeItem(key);
    }
  } catch { /* fine */ }
}
