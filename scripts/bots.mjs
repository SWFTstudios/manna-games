// Fills a room with pretend players so one person can try a game.
//   npm run bots -- WAVE 3        three bots join room WAVE
import { connectPlayer } from "./lib/player.mjs";

const [code, count = "3"] = process.argv.slice(2);
const base = process.env.BASE ?? "http://localhost:8787";
if (!/^[A-Za-z]{4}$/.test(code ?? "")) {
  console.error("Usage: npm run bots -- <ROOM CODE> [how many]");
  process.exit(1);
}
const NAMES = ["Dani", "Marcus", "Keisha", "Jo", "Priya", "Theo", "Sam"];
const CLUES = ["Could do this all day", "My legs had opinions", "Bring an extra layer", "Louder than I expected", "Worth waking up for", "I needed a nap after", "Smells better than it sounds"];
const wait = (min, max) => new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));

for (let i = 0; i < Math.min(Number(count), NAMES.length); i++) {
  const bot = await connectPlayer(base, code.toUpperCase(), NAMES[i]);
  console.log(`${NAMES[i]} joined`);
  let acted = "";
  bot.onState(async ({ room, me }) => {
    const g = room.game;
    if (!g || room.paused || !me.private?.prompt) return;
    const step = `${g.round}:${g.phase}`;
    if (step === acted) return;
    acted = step;
    if (g.phase === "clue") {
      await wait(2000, 7000);
      bot.send({ t: "clue", text: CLUES[(i + g.round) % CLUES.length] });
    } else if (g.phase === "reveal") {
      await wait(1000, 4000);
      bot.send({ t: "react", emoji: ["😂", "🤔", "👀"][i % 3] });
    } else if (g.phase === "vote") {
      await wait(2000, 6000);
      const others = g.clues.map((c) => c.player).filter((id) => id !== me.id).sort(() => Math.random() - 0.5);
      bot.send({ t: "vote", targets: others.slice(0, me.private.votesNeeded) });
    }
  });
  bot.onClose(() => process.exit(0));
}
console.log("Bots are in. Ctrl+C to remove them.");
