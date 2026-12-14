import { CLUE_MAX, type MoleShared, type Phase, type RevealedMole } from "../../../shared/protocol.ts";
import { randomInt, shuffle } from "../../random.ts";
import { clean, isProfane, looksPersonal, sharedKeyword } from "../../text.ts";
import type { GameContext, GameModule } from "../types.ts";
import { PRODUCTS, PROMPTS, type Side } from "./prompts.ts";
import { scoreRound, type ScoreLine } from "./scoring.ts";

const SECOND = 1000;
export const TIMES = {
  prompt: 8 * SECOND,
  clue: 45 * SECOND,
  clueReveal: 4 * SECOND,
  /** After the last clue the room argues it out. The VIP can cut this short. */
  talk: 45 * SECOND,
  vote: 30 * SECOND,
  result: [5 * SECOND, 6 * SECOND, 10 * SECOND],
  scores: 7 * SECOND,
} as const;

const TWIST_ROUND = 4;
/** Two moles in a group of four would be half the room, so the twist needs five. */
const TWIST_PLAYERS = 5;
/** A game starts with 4, and can carry on if one drops out. */
const MIN_TO_CONTINUE = 3;

export interface MoleState {
  usedPairs: string[];
  round: number;
  phase: Phase;
  pairId: string;
  crewSide: "a" | "b";
  /** Everyone dealt into this round. */
  roster: string[];
  moles: string[];
  twist: boolean;
  clues: Record<string, string>;
  order: string[];
  shown: number;
  talking: boolean;
  votes: Record<string, string[]>;
  resultStep: 0 | 1 | 2;
  scored: { moles: RevealedMole[]; points: ScoreLine[] } | null;
  notice: string | null;
}
type Ctx = GameContext<MoleState>;

const sides = (s: MoleState): { crew: Side; mole: Side } => {
  const pair = PROMPTS.find((p) => p.id === s.pairId)!;
  return s.crewSide === "a" ? { crew: pair.a, mole: pair.b } : { crew: pair.b, mole: pair.a };
};
const promptFor = (s: MoleState, id: string): string | null =>
  s.roster.includes(id) ? sides(s)[s.moles.includes(id) ? "mole" : "crew"].text : null;

function dealRound(ctx: Ctx, notice: string | null = null): void {
  const s = ctx.state;
  const players = ctx.players();
  const present = players.filter((p) => p.connected).map((p) => p.id);
  s.notice = notice;
  if (present.length < MIN_TO_CONTINUE) {
    s.phase = "waiting";
    s.notice = `Waiting for players to come back. ${MIN_TO_CONTINUE} are needed to carry on.`;
    ctx.timer(null);
    return;
  }

  let fresh = PROMPTS.filter((p) => !s.usedPairs.includes(p.id));
  if (fresh.length === 0) {
    s.usedPairs = [];
    fresh = PROMPTS;
  }
  const pair = fresh[randomInt(fresh.length)]!;
  s.usedPairs.push(pair.id);
  s.pairId = pair.id;
  s.crewSide = randomInt(2) === 0 ? "a" : "b";
  s.twist = ctx.rounds >= 5 && s.round === TWIST_ROUND && present.length >= TWIST_PLAYERS;
  s.roster = players.map((p) => p.id);
  s.moles = shuffle(present).slice(0, s.twist ? 2 : 1);
  s.clues = {};
  s.order = [];
  s.shown = 0;
  s.talking = false;
  s.votes = {};
  s.resultStep = 0;
  s.scored = null;
  s.phase = "prompt";
  ctx.timer(TIMES.prompt);
}

const redeal = (ctx: Ctx) => dealRound(ctx, "Someone left, so here's a fresh round.");

function advance(ctx: Ctx): void {
  const s = ctx.state;
  switch (s.phase) {
    case "waiting":
      return dealRound(ctx);

    case "prompt":
      s.phase = "clue";
      s.notice = null;
      return ctx.timer(TIMES.clue);

    case "clue": {
      // A mole who dropped without writing anything would leave nobody to find.
      const here = new Set(ctx.players().filter((p) => p.connected).map((p) => p.id));
      if (s.moles.some((id) => !here.has(id) && !s.clues[id])) return redeal(ctx);
      s.order = shuffle(s.roster);
      s.shown = 1;
      s.phase = "reveal";
      return ctx.timer(TIMES.clueReveal);
    }

    case "reveal":
      if (s.shown < s.order.length) {
        s.shown++;
        return ctx.timer(TIMES.clueReveal);
      }
      if (!s.talking) {
        s.talking = true;
        return ctx.timer(TIMES.talk);
      }
      s.phase = "vote";
      return ctx.timer(TIMES.vote);

    case "vote":
      s.scored = scoreRound({ moles: s.moles, clues: s.clues, votes: s.votes, crew: sides(s).crew });
      s.phase = "result";
      s.resultStep = 0;
      return ctx.timer(TIMES.result[0]);

    case "result":
      if (s.resultStep < 2) {
        s.resultStep = (s.resultStep + 1) as 1 | 2;
        // Points land with the reveal, so the scoreboard never gives it away.
        if (s.resultStep === 2) for (const line of s.scored!.points) ctx.award(line.player, line.points);
        return ctx.timer(TIMES.result[s.resultStep]);
      }
      s.phase = "scores";
      return ctx.timer(TIMES.scores);

    case "scores":
      if (s.round < ctx.rounds) {
        s.round++;
        return dealRound(ctx);
      }
      s.phase = "final";
      // Nothing anyone wrote is needed past this point.
      s.clues = {};
      s.votes = {};
      s.scored = null;
      ctx.timer(null);
      return ctx.finish();

    case "final":
      return;
  }
}

/** Move on early once every connected player has answered. */
function advanceIfAllDone(ctx: Ctx): void {
  const s = ctx.state;
  if (s.phase !== "clue" && s.phase !== "vote") return;
  const waitingFor = ctx.players().filter((p) => p.connected && s.roster.includes(p.id));
  const answers: Record<string, unknown> = s.phase === "clue" ? s.clues : s.votes;
  if (waitingFor.length > 0 && waitingFor.every((p) => answers[p.id])) advance(ctx);
}

export const mole: GameModule<MoleState> = {
  id: "mole",
  minPlayers: 4,
  maxPlayers: 8,

  create: (previous) => ({
    usedPairs: previous?.usedPairs ?? [],
    round: 1,
    phase: "waiting",
    pairId: "",
    crewSide: "a",
    roster: [],
    moles: [],
    twist: false,
    clues: {},
    order: [],
    shown: 0,
    talking: false,
    votes: {},
    resultStep: 0,
    scored: null,
    notice: null,
  }),

  start: (ctx) => dealRound(ctx),
  advance,

  action(ctx, playerId, message) {
    const s = ctx.state;
    if (!s.roster.includes(playerId)) return "You'll be dealt in next round.";

    if (message.t === "clue") {
      if (s.phase !== "clue") return "Time's up for clues.";
      if (s.clues[playerId]) return "Your clue is already in.";
      const text = clean(message.text, CLUE_MAX);
      if (!text) return "Write a short clue first.";
      if (isProfane(text)) return "Keep it friendly. Try another clue.";
      if (looksPersonal(text)) return "Leave out emails, links and phone numbers.";
      // Checked against their own prompt only, so this never hints at the other one.
      if (sharedKeyword(text, promptFor(s, playerId)!)) return "That uses a word from your secret moment. Be sneakier.";
      s.clues[playerId] = text;
      advanceIfAllDone(ctx);
      return null;
    }

    if (message.t === "vote") {
      if (s.phase !== "vote") return "Voting is closed.";
      if (s.votes[playerId]) return "Your vote is already in.";
      const targets = Array.isArray(message.targets) ? [...new Set(message.targets)] : [];
      if (targets.includes(playerId)) return "You can't vote for yourself.";
      if (targets.length !== s.moles.length || !targets.every((id) => s.roster.includes(id))) {
        return s.moles.length === 2 ? "Pick two players." : "Pick one player.";
      }
      s.votes[playerId] = targets;
      advanceIfAllDone(ctx);
      return null;
    }
    return null;
  },

  presence(ctx) {
    const s = ctx.state;
    const players = ctx.players();
    if (s.phase === "waiting") {
      if (players.filter((p) => p.connected).length >= MIN_TO_CONTINUE) dealRound(ctx);
      return;
    }
    const beforeResult = s.phase === "prompt" || s.phase === "clue" || s.phase === "reveal" || s.phase === "vote";
    if (beforeResult && s.moles.some((id) => !players.some((p) => p.id === id))) return redeal(ctx);
    advanceIfAllDone(ctx);
  },

  shared(ctx): MoleShared {
    const s = ctx.state;
    const revealing = s.phase === "reveal" || s.phase === "vote" || s.phase === "result";
    const step = s.resultStep;
    return {
      game: "mole",
      phase: s.phase,
      round: s.round,
      rounds: ctx.rounds,
      twist: s.twist,
      notice: s.notice,
      done: s.phase === "clue" ? Object.keys(s.clues) : s.phase === "vote" ? Object.keys(s.votes) : [],
      clues: revealing ? s.order.slice(0, s.shown).map((id) => ({ player: id, text: s.clues[id] ?? null })) : [],
      clueTotal: s.roster.length,
      talking: s.talking,
      result:
        s.phase === "result" && s.scored
          ? {
              step,
              votes: Object.entries(s.votes).map(([voter, targets]) => ({ voter, targets })),
              ...(step >= 1 && { prompts: { crew: sides(s).crew.text, mole: sides(s).mole.text } }),
              ...(step >= 2 && { moles: s.scored.moles, points: s.scored.points }),
            }
          : null,
      product: s.phase === "final" ? PRODUCTS[sides(s).crew.bottle] : null,
    };
  },

  private(ctx, playerId) {
    const s = ctx.state;
    const secret = s.phase === "prompt" || s.phase === "clue" || s.phase === "reveal" || s.phase === "vote";
    return {
      prompt: secret ? promptFor(s, playerId) : null,
      clue: s.clues[playerId] ?? null,
      votes: s.votes[playerId] ?? [],
      votesNeeded: s.moles.length || 1,
    };
  },
};
