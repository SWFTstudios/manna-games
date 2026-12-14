import qrcode from "qrcode-generator";
import { CATALOG } from "../shared/catalog.ts";
import { CLOSE, CODE_PATTERN, ROUND_OPTIONS, type MoleShared, type PublicPlayer, type RoomView } from "../shared/protocol.ts";
import { $, bottle, byScore, chip, countdown, esc, hex, painter, store, toast } from "./dom.ts";
import { connect, keepAwake } from "./net.ts";

const stage = $("stage");
const paint = painter(stage);
const paintBar = painter($("bar"));
const tick = countdown($("timer"));
const code = location.hash.slice(1).toUpperCase();
const token = store(`manna:host:${code}`).get();

let room: RoomView | null = null;
let origin = location.origin;

function qr(url: string): string {
  const q = qrcode(0, "M");
  q.addData(url);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

// ---- Screens ---------------------------------------------------------------

function lobby(r: RoomView): string {
  const url = `${origin}/${r.code}`;
  const here = r.players.filter((p) => p.connected).length;
  const short = r.minPlayers - here;
  const game = CATALOG.find((g) => g.id === r.gameId)!;
  return `<div class="lobby"><div class="joincard"><div class="qr" role="img" aria-label="QR code to join this room">${qr(url)}</div><div><p>Scan with your phone, or go to</p><b class="url">${esc(url.replace(/^https?:\/\//, ""))}</b><p>Room code</p><div class="bigcode">${esc(r.code)}</div></div></div>
    <div class="who"><h1>${esc(game.name)}</h1><p>${esc(game.blurb)}</p>
    <div class="chips">${r.players.map((p) => chip(p, `${p.vip ? "<i>VIP</i>" : ""}<button class="x" data-kick="${p.id}" aria-label="Remove ${esc(p.name)}">×</button>`)).join("")}</div>
    <p class="status">${short > 0 ? `${here} here. ${short} more to start.` : `${here} of ${r.maxPlayers} here. Ready when you are.`}</p>
    <div class="setup"><span>Rounds</span>${ROUND_OPTIONS.map((n) => `<button class="chip" data-rounds="${n}" aria-pressed="${n === r.rounds}">${n}</button>`).join("")}<button class="btn sun" data-do="start" ${short > 0 ? "disabled" : ""}>Start game</button></div></div></div>`;
}

function playing(r: RoomView, g: MoleShared): string {
  const find = (id: string) => r.players.find((p) => p.id === id)!;
  const notice = g.notice && g.phase !== "waiting" ? `<p class="notice">${esc(g.notice)}</p>` : "";
  const twist = g.twist ? `<p class="notice">Twist round: there are two moles.</p>` : "";
  const progress = () =>
    `<div class="chips big">${r.players.map((p) => `<span class="pchip${g.done.includes(p.id) ? " done" : ""}${p.connected ? "" : " away"}" style="--c:${hex(p.color)}">${bottle(p.color)}<b>${esc(p.name)}</b></span>`).join("")}</div>`;

  switch (g.phase) {
    case "waiting":
      return `<div class="center"><h1>Hold on a sec</h1><p>${esc(g.notice)}</p><p>Rejoin at room code ${esc(r.code)}.</p></div>`;
    case "prompt":
      return `<div class="center">${notice}${twist}<h1>Check your phone</h1><p>Read your secret moment. Don't show anyone.</p></div>`;
    case "clue":
      return `<div class="center">${twist}<h1>Describe your moment in one line</h1><p>Vague enough to hide it, clear enough to look innocent.</p>${progress()}</div>`;
    case "reveal":
    case "vote": {
      const head = g.phase === "vote" ? (g.twist ? "Vote for both moles" : "Vote for the mole") : g.talking ? "Talk it out" : "Here come the clues";
      const voted = g.phase === "vote" ? `<p class="status">${g.done.length} of ${r.players.filter((p) => p.connected).length} votes in</p>` : "";
      return `<div class="clues"><h1>${head}</h1>${twist}${voted}<ul>${g.clues.map((c, i) => {
        const p = find(c.player);
        const fresh = g.phase === "reveal" && !g.talking && i === g.clues.length - 1;
        return `<li class="${fresh ? "fresh" : ""}${g.done.includes(p.id) ? " done" : ""}" style="--c:${hex(p.color)}">${bottle(p.color)}<span><b>${esc(p.name)}</b><q>${c.text ? esc(c.text) : "..."}</q></span></li>`;
      }).join("")}</ul></div>`;
    }
    case "result": {
      const res = g.result!;
      if (res.step === 0) {
        const suspects = g.clues.map((c) => ({ p: find(c.player), by: res.votes.filter((v) => v.targets.includes(c.player)) })).sort((a, b) => b.by.length - a.by.length);
        return `<div class="clues"><h1>The votes are in</h1><ul>${suspects.map(({ p, by }) => `<li style="--c:${hex(p.color)}">${bottle(p.color)}<span><b>${esc(p.name)}</b><span class="by">${by.length ? by.map((v) => `<em style="--c:${hex(find(v.voter).color)}">${esc(find(v.voter).name)}</em>`).join("") : "No votes"}</span></span></li>`).join("")}</ul></div>`;
      }
      const both = `<div class="pair"><div><span>Most of you had</span><b>${esc(res.prompts!.crew)}</b></div><div class="odd"><span>The mole had</span><b>${esc(res.prompts!.mole)}</b></div></div>`;
      if (res.step === 1) return `<div class="center"><h1>Two different moments</h1>${both}</div>`;
      const moles = res.moles!;
      return `<div class="center"><h1>${moles.map((m) => esc(find(m.id).name)).join(" and ")} ${moles.length > 1 ? "were the moles" : "was the mole"}</h1>
        <div class="unmask">${moles.map((m) => `<div style="--c:${hex(find(m.id).color)}">${bottle(find(m.id).color)}<b>${m.caught ? "Caught!" : "Got away!"}</b></div>`).join("")}</div>
        <div class="points">${res.points!.map((l) => `<span style="--c:${hex(find(l.player).color)}"><b>${esc(find(l.player).name)} +${l.points}</b>${esc(l.reasons.join(", "))}</span>`).join("") || "<p>Nobody scored this round.</p>"}</div></div>`;
    }
    case "scores":
      return `<div class="center"><h1>Scores after round ${g.round}</h1>${board(r.players)}</div>`;
    case "final": {
      const ranked = byScore(r.players);
      const top = ranked[0]!.score;
      const winners = ranked.filter((p) => p.score === top);
      return `<div class="center"><h1>${top === 0 ? "Nobody scored. Rematch?" : `${winners.map((p) => esc(p.name)).join(" and ")} ${winners.length > 1 ? "win" : "wins"}!`}</h1>${board(r.players)}<button class="btn sun" data-do="again">Play again</button></div>`;
    }
  }
}

function board(players: PublicPlayer[]): string {
  const ranked = byScore(players);
  const top = Math.max(1, ranked[0]?.score ?? 1);
  return `<ol class="board">${ranked.map((p) => `<li style="--c:${hex(p.color)};--w:${(p.score / top) * 100}%">${bottle(p.color)}<b>${esc(p.name)}</b><span class="track"><i></i></span><strong>${p.score}</strong></li>`).join("")}</ol>`;
}

function render(): void {
  if (!room) return;
  const g = room.game;
  const live = room.status === "playing" && g;
  $("round").textContent = live ? `Round ${g.round} of ${g.rounds}` : "";
  $("roomcode").textContent = room.code;
  paint(room.status === "lobby" || !g ? lobby(room) : playing(room, g));
  paintBar(live ? `<button data-do="${room.paused ? "resume" : "pause"}">${room.paused ? "Resume" : "Pause"}</button><button data-do="skip" ${room.paused ? "disabled" : ""}>Skip ahead</button><button data-do="end">End game</button>` : `<a href="/">All games</a>`);
  $("paused").hidden = !room.paused;
  tick(room.msLeft, room.paused);
}

function gone(title: string, text: string): void {
  room = null;
  tick(null, false);
  paintBar("");
  paint(`<div class="center"><h1>${esc(title)}</h1><p>${esc(text)}</p><a class="btn sun" href="/">Pick a game</a></div>`);
}

// ---- Connect ---------------------------------------------------------------

$("full").addEventListener("click", () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
});

function float(emoji: string, player: string): void {
  const el = document.createElement("span");
  const name = room?.players.find((p) => p.id === player)?.name ?? "";
  el.className = "float";
  el.style.left = `${8 + Math.random() * 84}%`;
  el.innerHTML = `${esc(emoji)}<small>${esc(name)}</small>`;
  el.addEventListener("animationend", () => el.remove());
  document.body.append(el);
}

if (!CODE_PATTERN.test(code) || !token) gone("No room here yet", "Start a game from the games page and this screen will show the room.");
else {
  document.title = `${code} · Manna Games`;
  const config = fetch("/api/config").then((r) => r.json()).then((c: { origin: string }) => { origin = c.origin; render(); }).catch(() => {});
  void config;
  keepAwake();
  const net = connect(code, {
    online: (online) => $("offline").toggleAttribute("hidden", online),
    open: (send) => send({ t: "host", token }),
    message: (m) => {
      if (m.t === "state") {
        room = m.room;
        render();
      } else if (m.t === "react") float(m.emoji, m.player);
      else if (m.t === "error") toast(m.message);
    },
    closed: (reason) => {
      if (reason === CLOSE.gone) gone("This room has closed", "Rooms stay open for 2 hours. Start a fresh one whenever you like.");
    },
  });
  document.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-do],[data-kick],[data-rounds]");
    if (!el) return;
    const { do: action, kick, rounds } = el.dataset;
    if (kick) {
      const player = room?.players.find((p) => p.id === kick);
      if (player && confirm(`Remove ${player.name} from the room?`)) net.send({ t: "kick", player: kick });
    } else if (rounds) net.send({ t: "rounds", rounds: Number(rounds) });
    else if (action === "pause" || action === "resume") net.send({ t: "pause", paused: action === "pause" });
    else if (action === "end") {
      if (confirm("End this game and go back to the lobby?")) net.send({ t: "end" });
    } else if (action === "start" || action === "skip" || action === "again") net.send({ t: action });
  });
}
