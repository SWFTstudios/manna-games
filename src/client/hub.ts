import { CATALOG, type CatalogGame } from "../shared/catalog.ts";
import { CODE_PATTERN, ROUND_OPTIONS } from "../shared/protocol.ts";
import { $, esc, forgetOldRooms, store } from "./dom.ts";

const EFFORT = ["", "Easy", "Medium", "Hard"];
const filters = { q: "", sort: "title", players: 0, minutes: 0, types: new Set<string>(), ready: false };
const dialog = $<HTMLDialogElement>("dialog");
let rounds = 5;
forgetOldRooms();

const people = (g: CatalogGame) => (g.max === 1 ? "Solo" : `${g.min} to ${g.max} players`);
const byName = (a: CatalogGame, b: CatalogGame) => a.name.localeCompare(b.name);
const SORTS: Record<string, (a: CatalogGame, b: CatalogGame) => number> = {
  title: byName,
  fewest: (a, b) => a.min - b.min || byName(a, b),
  most: (a, b) => b.max - a.max || byName(a, b),
  time: (a, b) => a.minutes - b.minutes || byName(a, b),
  new: (a, b) => a.order - b.order,
  easy: (a, b) => a.effort - b.effort || byName(a, b),
};

$("types").innerHTML = [...new Set(CATALOG.map((g) => g.type))].sort()
  .map((t) => `<button class="chip" type="button" aria-pressed="false" data-type="${esc(t)}">${esc(t)}</button>`).join("");

function render(): void {
  const f = filters;
  const list = CATALOG.filter((g) =>
    `${g.name} ${g.type} ${g.blurb}`.toLowerCase().includes(f.q) &&
    (!f.players || (g.min <= f.players && f.players <= g.max)) &&
    (!f.minutes || g.minutes <= f.minutes) &&
    (!f.types.size || f.types.has(g.type)) &&
    (!f.ready || g.ready)).sort((a, b) => Number(b.ready) - Number(a.ready) || SORTS[f.sort]!(a, b)); // playable games lead
  $("grid").innerHTML = list.map((g) => `<article class="g"><div class="art" style="background:${g.color}"><span>${esc(g.type)}</span>${g.ready ? "" : "<em>Coming soon</em>"}${esc(g.icon)}</div>
    <div class="gb"><h3>${esc(g.name)}</h3><p>${esc(g.blurb)}</p><div class="meta"><span>${people(g)}</span><span>${g.minutes} min</span><span>${EFFORT[g.effort]}</span></div>
    ${g.ready ? `<button class="btn" type="button" data-host="${g.id}">Host this game</button>` : ""}</div></article>`).join("");
  $("count").textContent = `Showing ${list.length} of ${CATALOG.length} games`;
  $("empty").hidden = list.length > 0;
}

function reset(): void {
  Object.assign(filters, { q: "", sort: "title", players: 0, minutes: 0, ready: false });
  filters.types.clear();
  $<HTMLFormElement>("filters").reset();
  document.querySelectorAll("#filters .chip[aria-pressed]").forEach((c) => c.setAttribute("aria-pressed", "false"));
  render();
}

function openHost(id: string): void {
  const game = CATALOG.find((g) => g.id === id)!;
  dialog.innerHTML = `<div class="dg"><h2>${esc(game.name)}</h2><p>${esc(game.blurb)}</p><div class="meta"><span>${people(game)}</span><span>${game.minutes} min</span></div>
    <div class="rounds" role="group" aria-label="Rounds"><span>Rounds</span>${ROUND_OPTIONS.map((n) => `<button class="chip" type="button" data-rounds="${n}" aria-pressed="${n === rounds}">${n}</button>`).join("")}</div>
    <p class="tip">Open this on the screen everyone can see. Phones join from there.</p><p class="err" id="hosterr" role="alert"></p>
    <div class="row"><button class="btn sun" type="button" data-open="${game.id}">Open a room</button><button class="chip" type="button" data-close>Not now</button></div></div>`;
  dialog.showModal();
}

async function openRoom(button: HTMLButtonElement, game: string): Promise<void> {
  button.disabled = true;
  try {
    const res = await fetch("/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game, rounds }) });
    const body = (await res.json()) as { code: string; hostToken: string; message?: string };
    if (!res.ok) throw new Error(body.message);
    store(`manna:host:${body.code}`).set(body.hostToken);
    location.href = `/host#${body.code}`;
  } catch (error) {
    $("hosterr").textContent = (error instanceof Error && error.message) || "Couldn't open a room. Check your connection and try again.";
    button.disabled = false;
  }
}

document.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!el) return;
  const d = el.dataset;
  if (d.host) openHost(d.host);
  else if (d.open) void openRoom(el as HTMLButtonElement, d.open);
  else if (d.rounds) {
    rounds = Number(d.rounds);
    dialog.querySelectorAll("[data-rounds]").forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
  } else if ("close" in d) dialog.close();
  else if ("drawer" in d) $<HTMLDialogElement>("drawer").showModal();
  else if ("drawerClose" in d) $<HTMLDialogElement>("drawer").close();
  else if (d.type) {
    const on = !filters.types.delete(d.type);
    if (on) filters.types.add(d.type);
    el.setAttribute("aria-pressed", String(on));
    render();
  } else if (el.id === "ready") {
    filters.ready = !filters.ready;
    el.setAttribute("aria-pressed", String(filters.ready));
    render();
  } else if ("reset" in d) reset();
});

$("filters").addEventListener("submit", (e) => e.preventDefault());
$("filters").addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.name === "q") filters.q = el.value.trim().toLowerCase();
  if (el.name === "sort") filters.sort = el.value;
  if (el.name === "players") filters.players = Number(el.value);
  if (el.name === "minutes") filters.minutes = Number(el.value);
  render();
});

$("join").addEventListener("submit", (e) => {
  e.preventDefault();
  const code = $<HTMLInputElement>("code").value.trim().toUpperCase();
  if (CODE_PATTERN.test(code)) location.href = `/${code}`;
  else $("joinerr").textContent = "Codes are 4 letters, and never use O or I.";
});

fetch("/api/config").then((r) => r.json()).then((c: { shopUrl: string }) => {
  document.querySelectorAll<HTMLAnchorElement>("[data-shop]").forEach((a) => { a.href = new URL(a.dataset.shop!, c.shopUrl).href; });
}).catch(() => {});

render();
