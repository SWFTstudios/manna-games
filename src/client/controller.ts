import {
  BOTTLES, CLOSE, CLUE_MAX, CODE_PATTERN, NAME_MAX, REACTIONS,
  type BottleId, type MolePrivate, type MoleShared, type PublicPlayer, type RoomView,
} from "../shared/protocol.ts";
import { $, bottle, chip, countdown, esc, forgetOldRooms, hex, painter, store, toast } from "./dom.ts";
import { connect, keepAwake, type Connection } from "./net.ts";

const screen = $("screen");
const paint = painter(screen);
const tick = countdown($("timer"));
const code = location.pathname.slice(1).toUpperCase();

let net: Connection | null = null;
let room: RoomView | null = null;
let meId: string | null = null;
let mine: MolePrivate | null = null;
let taken: BottleId[] = [];
let color: BottleId | null = null;
let picks: string[] = [];
let shopUrl = "https://mannahydration.com";
forgetOldRooms();
// A random key for this room only. It lets a phone that locked or reloaded keep its seat.
const ticket = store(`manna:room:${code}`);

fetch("/api/config").then((r) => r.json()).then((c: { shopUrl: string }) => { shopUrl = c.shopUrl; }).catch(() => {});

// ---- Screens ---------------------------------------------------------------

function codeScreen(message = ""): void {
  tick(null, false);
  paint(`<form class="card pop" id="codeform"><h1>Got a room code?</h1><p>Type the 4 letters on the host's screen.</p>
    <input class="codein" name="code" maxlength="4" placeholder="ABCD" aria-label="Room code" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
    <p class="err" role="alert">${esc(message)}</p><button class="btn sun">Join</button></form>`);
}

function joinScreen(status: RoomView["status"], full: boolean): void {
  tick(null, false);
  if (status !== "lobby") {
    paint(`<div class="card pop"><h1>They've already started</h1><p>Hang tight. This page will let you in when room ${esc(code)} is back in the lobby.</p></div>`);
    return;
  }
  if (full) {
    paint(`<div class="card pop"><h1>This room is full</h1><p>Watch along on the big screen, or start your own game.</p><a class="btn sun" href="/">See the games</a></div>`);
    return;
  }
  if (!color || taken.includes(color)) color = BOTTLES.find((b) => !taken.includes(b.id))?.id ?? null;
  const typed = document.querySelector<HTMLInputElement>("#joinform [name=name]")?.value ?? "";
  const hadFocus = document.activeElement?.matches("#joinform [name=name]") ?? false;
  const changed = paint(`<form class="card pop" id="joinform"><h1>Join room <span class="code">${esc(code)}</span></h1>
    <label class="field">Nickname<input name="name" maxlength="${NAME_MAX}" autocomplete="off" autocapitalize="words" spellcheck="false" required></label>
    <fieldset><legend>Pick your bottle</legend><div class="bottles">${BOTTLES.map((b) =>
      `<label class="pick" style="--c:${b.hex}"><input type="radio" name="color" value="${b.id}" ${b.id === color ? "checked" : ""} ${taken.includes(b.id) ? "disabled" : ""}>${bottle(b.id)}<span>${b.name}</span></label>`).join("")}</div></fieldset>
    <button class="btn sun">Join game</button><p class="small">No sign-up and no email. Your nickname is erased when the room closes.</p></form>`);
  if (changed) {
    const input = document.querySelector<HTMLInputElement>("#joinform [name=name]")!;
    input.value = typed;
    if (hadFocus) input.focus();
  }
}

function lobby(r: RoomView, me: PublicPlayer): string {
  const here = r.players.filter((p) => p.connected).length;
  const short = r.minPlayers - here;
  const vip = r.players.find((p) => p.vip);
  return `<div class="card pop center">${bottle(me.color)}<h1>You're in, ${esc(me.name)}!</h1>
    <p>${short > 0 ? `Waiting for ${short} more ${short === 1 ? "player" : "players"}.` : me.vip ? "Everyone here? You're the VIP, so you start it." : `${esc(vip?.name ?? "The VIP")} starts the game.`}</p>
    ${me.vip ? `<button class="btn sun" data-do="start" ${short > 0 ? "disabled" : ""}>Start game</button>` : ""}</div>
    <div class="chips">${r.players.map((p) => chip(p, me.vip && p.id !== me.id ? `<button class="x" data-kick="${p.id}" aria-label="Remove ${esc(p.name)}">×</button>` : "")).join("")}</div>
    <button class="link" data-do="leave">Leave room</button>`;
}

const peek = (p: MolePrivate) =>
  p.prompt ? `<button class="peek" type="button" id="peek" aria-label="Hold to see your secret moment"><span class="cover">Hold to peek at your moment</span><span class="secret">${esc(p.prompt)}</span></button>` : "";

function play(r: RoomView, g: MoleShared, me: PublicPlayer): string {
  const p = mine;
  const name = (id: string) => esc(r.players.find((x) => x.id === id)?.name ?? "?");
  const skip = (label: string) => (me.vip ? `<button class="btn ghost" data-do="skip">${label}</button>` : "");
  if (r.paused) return `<div class="card center"><h1>Paused</h1><p>The host paused the game. Top up your water.</p></div>`;
  if (g.phase === "waiting") return `<div class="card center"><h1>Hold on</h1><p>${esc(g.notice)}</p></div>`;
  if (g.phase !== "final" && g.phase !== "scores" && g.phase !== "result" && !p?.prompt) {
    return `<div class="card center"><h1>Sit this one out</h1><p>You'll be dealt in next round.</p></div>`;
  }

  switch (g.phase) {
    case "prompt":
      return `<div class="card center pop moment"><p>Your secret moment</p><h1>${esc(p!.prompt)}</h1><p>Keep it to yourself. One player got a different one, and it could be you.</p></div>`;
    case "clue":
      return p!.clue
        ? `<div class="card center pop"><h1>Clue sent</h1><p class="quote">${esc(p!.clue)}</p><p>Waiting for everyone else.</p></div>${peek(p!)}`
        : `<form class="card" id="clueform"><h1>Describe your moment</h1><p>One line. Enough to prove you belong, not enough to help the mole.</p>${peek(p!)}
           <label class="field">Your clue<textarea name="clue" rows="2" maxlength="${CLUE_MAX}" enterkeyhint="send" required></textarea></label><span class="count" id="count">${CLUE_MAX} left</span>
           <button class="btn sun">Send clue</button></form>`;
    case "reveal":
      return `<div class="card center"><h1>${g.talking ? "Talk it out" : "Eyes on the big screen"}</h1><p>${g.talking ? "Who sounded a little off?" : "The clues are coming in."}</p></div>
        <div class="reacts">${REACTIONS.map((e) => `<button type="button" data-react="${e}" aria-label="React ${e}">${e}</button>`).join("")}</div>${peek(p!)}
        ${g.talking ? skip("Start the vote") : skip("Next clue")}`;
    case "vote": {
      if (p!.votes.length) return `<div class="card center pop"><h1>Vote's in</h1><p>You picked ${p!.votes.map(name).join(" and ")}.</p></div>`;
      const two = p!.votesNeeded === 2;
      const options = g.clues.filter((c) => c.player !== me.id);
      return `<form class="card" id="voteform"><h1>${two ? "Who are the two moles?" : "Who's the mole?"}</h1><div class="votes">${options.map((c) => {
        const who = r.players.find((x) => x.id === c.player)!;
        return `<button type="button" class="vote" data-vote="${c.player}" aria-pressed="${picks.includes(c.player)}" style="--c:${hex(who.color)}">${bottle(who.color)}<span><b>${esc(who.name)}</b>${c.text ? esc(c.text) : "..."}</span></button>`;
      }).join("")}</div><button class="btn sun" ${picks.length === p!.votesNeeded ? "" : "disabled"}>Lock ${two ? "both" : "it"} in</button></form>`;
    }
    case "result": {
      const res = g.result!;
      if (res.step < 2) return `<div class="card center"><h1>Moment of truth</h1><p>Look up at the big screen.</p></div>${skip("Next")}`;
      const line = res.points!.find((x) => x.player === me.id);
      const wasMole = res.moles!.some((m) => m.id === me.id);
      return `<div class="card center pop"><h1>${line ? `+${line.points}` : "No points"}</h1>${wasMole ? "<p><b>You were the mole!</b></p>" : ""}<p>${line ? esc(line.reasons.join(", ")) : "Next round's yours."}</p></div>${skip("Next")}`;
    }
    case "scores": {
      const place = r.players.filter((x) => x.score > me.score).length + 1;
      return `<div class="card center">${bottle(me.color)}<h1>${me.score} points</h1><p>You're in place ${place} of ${r.players.length}.</p></div>${skip(g.round < g.rounds ? "Next round" : "Final scores")}`;
    }
    case "final": {
      const won = me.score > 0 && me.score === Math.max(...r.players.map((x) => x.score));
      const product = g.product;
      return `<div class="card center pop">${bottle(me.color)}<h1>${won ? "You won!" : "Good game!"}</h1><p>${me.score} points</p>
        ${me.vip ? `<button class="btn sun" data-do="again">Play again</button>` : ""}</div>
        ${product ? `<a class="card shop" target="_blank" rel="noopener" href="${esc(new URL(product.path, shopUrl).href)}"><span>A good fit for that last round</span><b>${esc(product.name)}</b><span class="go">See it in the shop</span></a>` : ""}`;
    }
  }
}

function render(): void {
  const me = room?.players.find((p) => p.id === meId);
  if (!room || !me) return;
  const g = room.game;
  if (g?.phase !== "vote") picks = [];
  $("who").innerHTML = `${bottle(me.color)}<b>${esc(me.name)}</b>${me.vip ? `<i>VIP</i>` : ""}`;
  $("where").textContent = g && room.status === "playing" ? `Round ${g.round} of ${g.rounds}` : `Room ${room.code}`;
  const draft = document.querySelector<HTMLTextAreaElement>("#clueform textarea")?.value;
  if (paint(room.status === "lobby" || !g ? lobby(room, me) : play(room, g, me))) {
    const box = document.querySelector<HTMLTextAreaElement>("#clueform textarea");
    if (box && draft) box.value = draft;
  }
  tick(room.msLeft, room.paused);
}

// ---- Input -----------------------------------------------------------------

screen.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const data = new FormData(form);
  if (form.id === "codeform") {
    const next = String(data.get("code")).toUpperCase();
    if (CODE_PATTERN.test(next)) location.href = `/${next}`;
    else codeScreen("Codes are 4 letters, and never use O or I.");
  } else if (form.id === "joinform") {
    const name = String(data.get("name")).trim();
    if (color) net?.send({ t: "join", name, color });
  } else if (form.id === "clueform") net?.send({ t: "clue", text: String(data.get("clue")) });
  else if (form.id === "voteform") net?.send({ t: "vote", targets: picks });
});

screen.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  if (input.name === "color") color = input.value as BottleId;
});
screen.addEventListener("input", (e) => {
  const box = e.target as HTMLTextAreaElement;
  if (box.name !== "clue") return;
  box.value = box.value.replace(/\n/g, " ");
  $("count").textContent = `${CLUE_MAX - box.value.length} left`;
});
screen.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.target as HTMLElement).matches("textarea")) {
    e.preventDefault();
    (e.target as HTMLTextAreaElement).form!.requestSubmit();
  }
  if ((e.key === " " || e.key === "Enter") && (e.target as HTMLElement).id === "peek") $("peek").classList.add("open");
});
screen.addEventListener("pointerdown", (e) => (e.target as HTMLElement).closest("#peek")?.classList.add("open"));
for (const type of ["pointerup", "pointercancel", "keyup", "blur"]) {
  window.addEventListener(type, () => document.getElementById("peek")?.classList.remove("open"));
}
screen.addEventListener("contextmenu", (e) => (e.target as HTMLElement).closest("#peek") && e.preventDefault());

screen.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-do],[data-kick],[data-vote],[data-react]");
  if (!el || !net) return;
  const { do: action, kick, vote, react } = el.dataset;
  if (action === "reload") return location.reload();
  if (kick) {
    const player = room?.players.find((p) => p.id === kick);
    if (player && confirm(`Remove ${player.name} from the room?`)) net.send({ t: "kick", player: kick });
  } else if (react) net.send({ t: "react", emoji: react });
  else if (vote) {
    const max = mine?.votesNeeded ?? 1;
    picks = picks.includes(vote) ? picks.filter((id) => id !== vote) : [...picks, vote].slice(-max);
    render();
  } else if (action === "leave") {
    if (confirm("Leave this room?")) net.send({ t: "leave" });
  } else if (action === "start" || action === "skip" || action === "again") net.send({ t: action });
});

// ---- Connect ---------------------------------------------------------------

if (!CODE_PATTERN.test(code)) codeScreen();
else {
  document.title = `${code} · Manna Games`;
  net = connect(code, {
    online: (online) => $("offline").toggleAttribute("hidden", online),
    open: (send) => {
      const saved = ticket.get();
      if (saved) send({ t: "rejoin", token: saved });
    },
    message: (m) => {
      if (m.t === "joined") {
        meId = m.playerId;
        ticket.set(m.token);
        keepAwake();
      } else if (m.t === "state" && m.me) {
        room = m.room;
        mine = m.me.private;
        render();
      } else if (m.t === "peek") {
        taken = m.taken;
        if (!meId && !ticket.get()) joinScreen(m.status, m.full);
      } else if (m.t === "error") {
        if (m.code === "rejoin") {
          ticket.set(null);
          meId = null;
        }
        toast(m.message);
      }
    },
    closed: (reason) => {
      tick(null, false);
      if (reason !== CLOSE.replaced) ticket.set(null);
      if (reason === CLOSE.replaced) paint(`<div class="card center"><h1>Playing in another tab</h1><p>This room is open somewhere else on your phone.</p><button class="btn sun" data-do="reload">Play here instead</button></div>`);
      else if (reason === CLOSE.kicked) paint(`<div class="card center"><h1>You're out of the room</h1><p>Want back in? Ask the host for a spot.</p><a class="btn sun" href="/">See the games</a></div>`);
      else codeScreen(`Room ${code} isn't open. Check the code on the big screen.`);
    },
  });
}
