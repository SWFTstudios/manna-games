# Manna Games

Party games for [Manna Hydration](https://mannahydration.com). One big screen,
everyone joins on their phone with a QR code or a 4-letter room code. No sign-in.

The Mole is playable. Seven more games are listed on the hub as coming soon.

## Run it on this computer

Needs Node 22.18 or newer.

```bash
npm install
npm run dev
```

Open the address it prints on your TV or laptop and choose **Host The Mole**.
Phones on the same wifi scan the QR code. If macOS asks whether to allow incoming
connections, allow it, or phones can't reach your computer.

The Mole needs at least 4 players. To try it alone, open a room, join on your own
phone, then add three pretend players in a second terminal window:

```bash
npm run bots -- WAVE 3
```

Use your room's code in place of `WAVE`.

## Check it

| Command | What it does |
| --- | --- |
| `npm test` | Rules, scoring and the prompt list |
| `npm run test:e2e` | A whole game over live connections. Needs `npm run dev` running |
| `npm run typecheck` | Types |

## How it works

- **PartyKit:** rooms use [PartyServer](https://github.com/cloudflare/partykit),
  PartyKit's library for running inside your own Cloudflare account, and phones
  connect with `partysocket`. It deploys with Wrangler, so there is no separate
  PartyKit account or host.
- **One room, one object:** each room code is a Durable Object that holds the
  lobby, the clock and the game. It sleeps between messages and erases itself.
- **The server decides everything.** Screens only draw what they are sent, and a
  phone is only sent its own secret.
- **The QR code** is drawn in the browser from the join link.

```
src/shared/            Messages, limits, and the list of games on the hub
src/server/index.ts    Opens rooms, routes connections and /WAVE links
src/server/room.ts     Lobby, reconnecting, VIP, timers, erasing
src/server/games/      One folder per game, rules only
src/client/            Hub, TV and phone screens
public/                Pages, styles, fonts
```

**Adding a game:** write a module that implements `GameModule`
(`src/server/games/types.ts`), list it in `src/server/games/index.ts`, add its
screens to `host.ts` and `controller.ts`, and set `ready: true` in
`src/shared/catalog.ts`. `shared()` and `private()` are typed for The Mole today,
so the second game should widen those types in `protocol.ts`.

## Put it online

Nothing has been deployed yet. Account ids are never in the code. They come from
`.env`, which git ignores.

1. Check which Cloudflare account is signed in: `npm run whoami`
2. Copy `.env.example` to `.env` and paste in that account's id.
3. `npm run deploy`

The first deploy gives a `manna-games.<account>.workers.dev` address. The QR code
uses whatever address the TV opened, so nothing else needs setting for a demo.

## Move to the Core Home account

Demo and testing happen on the SWFT Studios account. To publish from the
it@corehome.com account:

1. `npx wrangler logout`, then `npx wrangler login` as it@corehome.com.
2. `npm run whoami`, and put the new account id in `.env`.
3. For a custom address such as `play.mannahydration.com`, the domain's DNS zone
   must be in that Cloudflare account. Then add to `wrangler.jsonc`:
   ```jsonc
   "routes": [{ "pattern": "play.mannahydration.com", "custom_domain": true }],
   "workers_dev": false,
   ```
   and set `PUBLIC_ORIGIN` to `https://play.mannahydration.com`.
4. `npm run deploy`, then play one full game on real phones.
5. Delete the old `manna-games` Worker from the SWFT Studios account.

There is no data to move. Rooms last two hours at most, so switch when nobody is
playing. If the shop's address changes, update `SHOP_URL` in `wrangler.jsonc` and
`frame-ancestors` in `public/_headers`.

## Privacy

See [PRIVACY.md](PRIVACY.md).

## The Mole: choices made while building

The design sheet is the source of the rules. Where it left room:

- The two-mole twist (round 4) needs 5 players and a 5 or 7 round game. Everyone
  votes for two people that round.
- After the last clue there are up to 45 seconds to talk. The VIP or host can
  start the vote sooner.
- If the mole leaves for good, the round is dealt again. If their phone only
  drops after they sent a clue, the round carries on.
- "Near match" means a caught mole's clue used a word from the real prompt or
  from that prompt's hint list in `prompts.ts`.
- The last screen links to a matching bottle. Winner codes are not built, because
  the reward has not been decided.

The 30 prompt pairs are a first draft and need a read-through by Manna.
