import assert from "node:assert/strict";
import { test } from "node:test";
import { mole, type MoleState } from "../src/server/games/mole/game.ts";
import { PROMPTS } from "../src/server/games/mole/prompts.ts";
import { scoreRound } from "../src/server/games/mole/scoring.ts";
import type { GameContext } from "../src/server/games/types.ts";
import { isProfane, looksPersonal, sharedKeyword } from "../src/server/text.ts";

const crew = { text: "A hot day at the beach", hints: ["sand", "waves"], bottle: "hydra" as const };
const all = (ids: string[], text = "nothing to see") => Object.fromEntries(ids.map((id) => [id, text]));
const pointsOf = (r: ReturnType<typeof scoreRound>) => Object.fromEntries(r.points.map((p) => [p.player, p.points]));

test("caught mole: spotters get 100, mole gets nothing", () => {
  const r = scoreRound({ moles: ["m"], clues: all(["a", "b", "c", "m"]), votes: { a: ["m"], b: ["m"], c: ["a"], m: ["a"] }, crew });
  assert.equal(r.moles[0]!.caught, true);
  assert.deepEqual(pointsOf(r), { a: 100, b: 100 });
});

test("fewer than half: the mole escapes with 300", () => {
  const r = scoreRound({ moles: ["m"], clues: all(["a", "b", "c", "m"]), votes: { a: ["m"], b: ["a"], c: ["b"], m: ["a"] }, crew });
  assert.equal(r.moles[0]!.caught, false);
  assert.deepEqual(pointsOf(r), { m: 300, a: 100 });
});

test("exactly half counts as caught", () => {
  const r = scoreRound({ moles: ["m"], clues: all(["a", "b", "c", "d", "m"]), votes: { a: ["m"], b: ["m"], c: ["a"], d: ["a"], m: ["a"] }, crew });
  assert.equal(r.moles[0]!.caught, true);
});

test("near-match bonus for a caught mole", () => {
  const r = scoreRound({ moles: ["m"], clues: { ...all(["a", "b", "c"]), m: "sandy toes, sand everywhere" }, votes: { a: ["m"], b: ["m"], c: ["m"], m: ["a"] }, crew });
  assert.equal(pointsOf(r).m, 100);
});

test("best acting when everyone blames one innocent player", () => {
  const r = scoreRound({ moles: ["m"], clues: all(["a", "b", "c", "m"]), votes: { a: ["b"], b: ["a"], c: ["a"], m: ["a"] }, crew });
  assert.equal(pointsOf(r).a, 100);
  assert.equal(pointsOf(r).m, 300);
});

test("no clue means no points", () => {
  const r = scoreRound({ moles: ["m"], clues: all(["b", "c", "m"]), votes: { a: ["m"], b: ["m"], c: ["m"] }, crew });
  assert.deepEqual(pointsOf(r), { b: 100, c: 100 });
});

test("text checks", () => {
  assert.ok(sharedKeyword("So many hikes", "A snowy hike in the mountains"));
  assert.ok(sharedKeyword("just jogging", "A sunrise jog"));
  assert.ok(!sharedKeyword("in the middle of it", "A hot day at the beach"));
  assert.ok(isProfane("f u c k"));
  for (const ok of ["Scunthorpe", "Cassie", "Dickens", "Sand gets everywhere", "I needed a nap after"]) assert.ok(!isProfane(ok), ok);
});

test("personal details are refused, ordinary clues are not", () => {
  for (const bad of ["me@example.com", "call 555-010-0199", "www.site.com", "find me at site.com"]) assert.ok(looksPersonal(bad), bad);
  for (const ok of ["Up at 5 a.m. again", "26.2 reasons to quit", "Ran out of water. Twice"]) assert.ok(!looksPersonal(ok), ok);
});

test("content bank: 30 unique pairs, clean, and each side distinct", () => {
  assert.equal(PROMPTS.length, 30);
  assert.equal(new Set(PROMPTS.map((p) => p.id)).size, 30);
  for (const p of PROMPTS) {
    assert.notEqual(p.a.text, p.b.text);
    for (const side of [p.a, p.b]) {
      assert.ok(side.hints.every((x) => /^[a-z0-9]+$/.test(x)), side.text);
      assert.ok(!isProfane(side.text), side.text);
    }
  }
});

// ---- Flow ------------------------------------------------------------------

function game(n: number, rounds = 5) {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, connected: true }));
  const log = { timer: null as number | null, finished: false, scores: {} as Record<string, number> };
  const ctx: GameContext<MoleState> = {
    state: mole.create(null), rounds,
    players: () => players,
    timer: (ms) => { log.timer = ms; },
    award: (id, pts) => { log.scores[id] = (log.scores[id] ?? 0) + pts; },
    finish: () => { log.finished = true; },
  };
  mole.start(ctx);
  const s = ctx.state;
  const clue = (id: string, text = "could be anything") => mole.action(ctx, id, { t: "clue", text });
  const vote = (id: string, ...targets: string[]) => mole.action(ctx, id, { t: "vote", targets });
  const to = (phase: string) => { for (let i = 0; i < 40 && s.phase !== phase; i++) mole.advance(ctx); assert.equal(s.phase, phase); };
  return { ctx, s, players, log, clue, vote, to };
}

test("a full game runs to the end with no prompts repeated, even if nobody answers", () => {
  const g = game(5);
  let steps = 0;
  while (!g.log.finished && steps++ < 500) mole.advance(g.ctx);
  assert.ok(g.log.finished);
  assert.equal(g.s.usedPairs.length, 5);
  assert.equal(new Set(g.s.usedPairs).size, 5);
  assert.deepEqual([g.s.clues, g.s.votes, g.s.scored], [{}, {}, null]);
});

test("the twist is round 4, with two moles and two votes, and needs five players", () => {
  for (const [n, moles] of [[5, 2], [4, 1]] as const) {
    const g = game(n);
    while (g.s.round < 4) mole.advance(g.ctx);
    assert.equal(g.s.moles.length, moles);
    assert.equal(mole.private(g.ctx, "p0")!.votesNeeded, moles);
  }
  const short = game(6, 3);
  while (!short.log.finished) { assert.equal(short.s.moles.length, 1); mole.advance(short.ctx); }
});

test("clues and votes move the game on once everyone connected is in", () => {
  const g = game(4);
  g.to("clue");
  g.players[3]!.connected = g.s.moles[0] === "p3";
  const here = g.players.filter((p) => p.connected);
  for (const p of here) assert.equal(g.clue(p.id), null);
  assert.equal(g.s.phase, "reveal");
  g.to("vote");
  assert.match(g.vote("p0", "p0")!, /yourself/);
  assert.match(g.vote("p0", "p1", "p2")!, /one/);
  assert.match(g.vote("p0", "ghost")!, /one/);
  for (const p of here) assert.equal(g.vote(p.id, p.id === "p0" ? "p1" : "p0"), null);
  assert.equal(g.s.phase, "result");
});

test("clues can't quote the prompt, run long or be rude", () => {
  const g = game(4);
  g.to("clue");
  const prompt = mole.private(g.ctx, "p0")!.prompt!;
  assert.match(g.clue("p0", prompt)!, /secret moment/);
  assert.match(g.clue("p0", "   ")!, /Write/);
  assert.match(g.clue("p0", "what the fuck")!, /friendly/);
  assert.equal(g.clue("p0", "z".repeat(200)), null);
  assert.equal(g.s.clues.p0!.length, 60);
  assert.match(g.clue("p0")!, /already/);
});

test("nothing sent before the reveal gives the mole away", () => {
  const g = game(6);
  for (const phase of ["prompt", "clue", "reveal", "vote"]) {
    g.to(phase);
    const tv = JSON.stringify(mole.shared(g.ctx));
    const pair = PROMPTS.find((p) => p.id === g.s.pairId)!;
    assert.ok(!tv.includes(pair.a.text) && !tv.includes(pair.b.text), `prompt on the TV during ${phase}`);
    assert.ok(!tv.includes('"moles"'));
    const keys = g.players.map((p) => Object.keys(mole.private(g.ctx, p.id)!).join());
    assert.equal(new Set(keys).size, 1);
  }
  g.to("result");
  assert.equal(mole.shared(g.ctx).result!.moles, undefined);
  assert.deepEqual(g.log.scores, {});
});

test("the round is dealt again if the mole leaves, but not if someone else does", () => {
  const g = game(6);
  g.to("clue");
  const innocent = g.players.findIndex((p) => !g.s.moles.includes(p.id));
  const [gone] = g.players.splice(innocent, 1);
  mole.presence(g.ctx);
  assert.equal(g.s.phase, "clue");
  assert.ok(g.s.roster.includes(gone!.id));
  const before = g.s.pairId;
  g.players.splice(g.players.findIndex((p) => g.s.moles.includes(p.id)), 1);
  mole.presence(g.ctx);
  assert.equal(g.s.phase, "prompt");
  assert.notEqual(g.s.pairId, before);
  assert.equal(g.s.round, 1);
});

test("waits when too few are left, then picks up when they return", () => {
  const g = game(4);
  g.to("scores");
  g.players[0]!.connected = g.players[1]!.connected = false;
  mole.advance(g.ctx);
  assert.equal(g.s.phase, "waiting");
  assert.equal(g.log.timer, null);
  g.players[0]!.connected = true;
  mole.presence(g.ctx);
  assert.equal(g.s.phase, "prompt");
  assert.ok(!g.s.moles.includes("p1"));
});
