// Plays a whole game over real WebSockets against a running `npm run dev`.
import assert from "node:assert/strict";
import { connectPlayer } from "./lib/player.mjs";

const base = process.env.BASE ?? "http://localhost:8787";
const step = (text) => console.log(`  ok  ${text}`);
const post = (body, headers = {}) =>
  fetch(`${base}/api/rooms`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

assert.equal((await post({ game: "sip" })).status, 400);
assert.equal((await post({ game: "constructor" })).status, 400);
assert.equal((await post({ game: "mole" }, { Origin: "https://evil.example" })).status, 403);
const { code, hostToken } = await (await post({ game: "mole", rounds: 5 })).json();
assert.match(code, /^[A-HJ-NP-Z]{4}$/);
step(`room ${code} opened; unknown games and other sites refused`);

await assert.rejects(connectPlayer(base, code === "ZZZZ" ? "YYYY" : "ZZZZ", "Lost"), /Room not found/);
step("a code with no room is turned away");

const host = { state: null, waiters: new Set(), reacts: 0 };
const ws = new WebSocket(`${base.replace(/^http/, "ws")}/parties/room/${code}`);
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.t === "react") host.reacts++;
  if (m.t !== "state") return;
  assert.equal(m.me, undefined);
  host.state = m.room;
  for (const w of [...host.waiters]) w();
};
await new Promise((r) => (ws.onopen = r));
const hostSend = (m) => ws.send(JSON.stringify(m));
const hostUntil = (test, label, ms = 20000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`TV: timed out waiting for ${label}`)), ms);
    const check = () => {
      if (!host.state || !test(host.state)) return;
      clearTimeout(timer);
      host.waiters.delete(check);
      resolve(host.state);
    };
    host.waiters.add(check);
    check();
  });
hostSend({ t: "host", token: "x".repeat(hostToken.length) });
hostSend({ t: "start" });
await new Promise((r) => setTimeout(r, 200));
assert.equal(host.state, null);
hostSend({ t: "host", token: hostToken });
await hostUntil((r) => r.status === "lobby", "lobby");
step("TV connects with its own key, and not without it");

const players = [];
for (const name of ["Dani", "Marcus", "Keisha", "Jo", "Priya"]) players.push(await connectPlayer(base, code, name));
await assert.rejects(connectPlayer(base, code, "dani"), /already has that name/);
await assert.rejects(connectPlayer(base, code, "a@b.com"), /nickname/);
let room = await hostUntil((r) => r.players.length === 5, "five players");
assert.equal(room.players.filter((p) => p.vip).length, 1);
assert.ok(room.players[0].vip);
assert.ok(!JSON.stringify(room).includes(players[0].token));
step("five phones join, first is VIP, duplicate names refused, no keys leaked");

players[1].send({ t: "start" });
await players[1].until(() => players[1].errors.length > 0, "refusal").catch(() => {});
assert.match(players[1].errors[0], /Only the VIP/);
players[0].send({ t: "start" });
await hostUntil((r) => r.status === "playing", "start");
await assert.rejects(connectPlayer(base, code, "Late"), /already started/);
step("only the VIP can start, and latecomers wait");

const vip = () => players[0];
const total = {};
for (let round = 1; round <= 5; round++) {
  await hostUntil((r) => r.game.round === round && r.game.phase === "prompt", `round ${round}`);
  await Promise.all(players.map((p) => p.until((s) => s.room.game.round === round && s.me.private.prompt, "prompt")));
  const prompts = players.map((p) => p.state.me.private.prompt);
  const counts = Object.groupBy(prompts, (p) => p);
  const sizes = Object.values(counts).map((c) => c.length).sort();
  assert.deepEqual(sizes, round === 4 ? [2, 3] : [1, 4]);
  if (round !== 1) vip().send({ t: "skip" });
  await hostUntil((r) => r.game.phase === "clue", "clue", 12000);
  if (round === 1) step("prompts dealt, and the 8 second timer moved on by itself");

  if (round === 2) {
    hostSend({ t: "pause", paused: true });
    room = await hostUntil((r) => r.paused, "pause");
    const left = room.msLeft;
    await new Promise((r) => setTimeout(r, 1200));
    hostSend({ t: "pause", paused: false });
    room = await hostUntil((r) => !r.paused, "resume");
    assert.ok(Math.abs(room.msLeft - left) < 300);
    const old = players[2];
    old.ws.close();
    await hostUntil((r) => !r.players[2].connected, "drop");
    players[2] = await connectPlayer(base, code, "Keisha", old.token);
    assert.equal(players[2].id, old.id);
    await players[2].until((s) => s.me.private.prompt === prompts[2], "same prompt back");
    step("pause holds the clock; a dropped phone comes back as the same player");
  }

  players.forEach((p, i) => p.send({ t: "clue", text: `Number ${i + 1} says hello` }));
  await hostUntil((r) => r.game.phase === "reveal", "reveal");
  players[3].send({ t: "react", emoji: "😂" });
  players[3].send({ t: "react", emoji: "<b>" });
  while (host.state.game.phase === "reveal") {
    const { clues, talking } = host.state.game;
    vip().send({ t: "skip" });
    await hostUntil((r) => r.game.phase !== "reveal" || r.game.clues.length !== clues.length || r.game.talking !== talking, "next clue");
  }
  assert.equal(host.state.game.clues.length, 5);
  const moles = players.filter((_, i) => counts[prompts[i]].length === Math.min(...Object.values(counts).map((c) => c.length)));
  // Everyone finds the moles; moles point elsewhere.
  for (const p of players) {
    const pool = [...moles, ...players].filter((x) => x !== p).map((x) => x.id);
    p.send({ t: "vote", targets: [...new Set(pool)].slice(0, moles.length) });
  }
  room = await hostUntil((r) => r.game.phase === "result", "result");
  assert.equal(room.game.result.moles, undefined);
  vip().send({ t: "skip" });
  await hostUntil((r) => r.game.result?.step === 1, "prompts shown");
  vip().send({ t: "skip" });
  room = await hostUntil((r) => r.game.result?.step === 2, "mole shown");
  assert.deepEqual(room.game.result.moles.map((m) => m.id).sort(), moles.map((m) => m.id).sort());
  assert.ok(room.game.result.moles.every((m) => m.caught));
  for (const line of room.game.result.points) total[line.player] = (total[line.player] ?? 0) + line.points;
  for (const p of room.players) assert.equal(p.score, total[p.id] ?? 0);
  vip().send({ t: "skip" });
  await hostUntil((r) => r.game.phase === "scores", "scores");
  vip().send({ t: "skip" });
}
// Reactions sent too quickly are dropped, and only real emoji get through.
assert.ok(host.reacts >= 1 && host.reacts <= 5);
room = await hostUntil((r) => r.status === "final", "final");
assert.ok(room.game.product.path.startsWith("/products/"));
step("five rounds played, twist in round 4, scores add up, final screen reached");

players[0].ws.close();
await hostUntil((r) => r.players[1].vip, "new VIP");
players[1].send({ t: "again" });
await hostUntil((r) => r.status === "lobby", "lobby again");
hostSend({ t: "kick", player: players[4].id });
await hostUntil((r) => r.players.length === 4, "kick");
step("VIP passes on, play again works, and the host can remove a player");
console.log("\nAll good.");
process.exit(0);
