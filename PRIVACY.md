# What Manna Games knows about players

Short version: a nickname and a bottle color, for as long as the room is open.
There is no sign-in, no account, and nowhere to enter an email, phone number,
address or payment detail. The game app has no connection to Shopify customer
records, so it has no customer data to leak.

## What exists, and for how long

| Data | Where | Gone when |
| --- | --- | --- |
| Nickname (up to 12 characters), bottle color, score | The room, on Cloudflare | The room is erased: 10 minutes after the last screen leaves, or 2 hours after it opened, whichever is first |
| Clues and votes | The room, on Cloudflare | Replaced each round, cleared when the game ends |
| A random key for that one room | The player's own phone or the TV's browser | Cleared when they leave, or the next time they open the site after 2 hours |

The random key is not linked to a person. It only lets a phone that locked or
reloaded take its own seat back.

## What protects players

- Nicknames and clues that look like an email, link or phone number are refused,
  and both pass a profanity filter.
- The host can remove a player. Players can leave.
- No cookies, analytics, ads or pixels. Fonts and scripts come from this site,
  and the browser is told to refuse anything from elsewhere (`public/_headers`).
- Request logs are off in `wrangler.jsonc`, because they include IP addresses.
- The server never sends a phone anyone else's secret prompt.

## What to know before telling customers "nothing is kept"

- Cloudflare handles every visitor's IP address to deliver the site, as any host
  does. The app uses it for a moment to limit how many rooms one connection can
  open, and does not store it.
- Cloudflare can restore this kind of storage to any point in the last 30 days.
  That is an account owner's recovery tool, not something the app exposes, and
  it may cover erased rooms. "Erased from the app" is accurate. "Unrecoverable"
  is not a promise we can make.
- Anyone with the 4-letter code can join while a room is in its lobby.
- The filters catch common cases, not every possible one. People can still type
  a real name as a nickname.

## Rules for later features

- **Rewards:** codes are made by the shop, single-use, and shown to the winner.
  The game app never asks who the winner is.
- **Email sign-up:** if marketing wants one, it lives on the Shopify site as a
  separate, unticked choice. It is never part of playing.
- **Counts:** totals only, such as games played per day. Never per person.

This describes how the app works. It is not legal advice, and the shop's privacy
policy should be checked before the public launch.
