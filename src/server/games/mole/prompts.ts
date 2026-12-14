// The Mole's content bank: 30 pairs of everyday moments.
//
// The two sides of a pair share a setting and differ by one clear idea (hot and
// cold, morning and night, solo and crowd), so an honest clue can fit both.
// Either side can be the crew's, chosen at random each round.
//
// `hints` are words a player would naturally use for that side. They are only
// used for scoring: a caught mole whose clue hits the crew's prompt or hints
// gets the "near match" bonus.

export interface Side {
  text: string;
  hints: string[];
  bottle: "hydra" | "leisure";
}
export interface PromptPair {
  id: string;
  theme: "workout" | "road trip" | "summer" | "first day" | "home" | "travel";
  a: Side;
  b: Side;
}

const h = (text: string, hints: string): Side => ({ text, hints: hints.split(" "), bottle: "hydra" });
const l = (text: string, hints: string): Side => ({ text, hints: hints.split(" "), bottle: "leisure" });

export const PROMPTS: PromptPair[] = [
  // Workouts
  { id: "w1", theme: "workout", a: h("A sunrise jog through the park", "early sun birds dew quiet breakfast"), b: h("A midnight run through the city", "late dark lights streets empty moon") },
  { id: "w2", theme: "workout", a: h("A packed spin class", "bike pedal instructor music crowd loud"), b: h("A solo bike ride in the country", "hills wind alone fields quiet road") },
  { id: "w3", theme: "workout", a: l("A hot yoga class", "sweat mat stretch humid pose towel"), b: l("Stretching on a chilly beach", "sand wind waves cold cozy layers") },
  { id: "w4", theme: "workout", a: h("Your first day back at the gym", "sore weights machines mirror lost membership"), b: h("The last mile of a marathon", "finish crowd legs medal cramp cheering") },
  { id: "w5", theme: "workout", a: h("Swimming laps in an indoor pool", "chlorine lane goggles flip cap echo"), b: h("Swimming in a cold lake", "freezing fish mud deep dock weeds") },
  // Road trips
  { id: "r1", theme: "road trip", a: l("A road trip with your best friends", "singing playlist snacks laughing loud shotgun"), b: l("A road trip with your parents", "maps stops dad mom directions early") },
  { id: "r2", theme: "road trip", a: h("Driving through the desert at noon", "heat sun dry sand cactus ac"), b: h("Driving through a snowstorm", "ice slow wipers white heater chains") },
  { id: "r3", theme: "road trip", a: l("A gas station snack run at 2am", "chips tired lights empty candy coffee"), b: l("A fancy brunch on a Sunday", "eggs mimosa pancakes dressed wait coffee") },
  { id: "r4", theme: "road trip", a: l("Stuck in rush hour traffic", "honking late brake horn commute slow"), b: l("Stuck in a very long airport line", "shoes late bags passport security slow") },
  { id: "r5", theme: "road trip", a: l("Sleeping in a camper van", "cramped blanket parking stars tiny wheels"), b: l("Sleeping in a five-star hotel", "robe pillow service lobby soft minibar") },
  // Summer
  { id: "s1", theme: "summer", a: h("A hot day at the beach", "sand sunscreen waves towel salt umbrella"), b: l("A snowy hike in the mountains", "boots cold gloves toes trail layers") },
  { id: "s2", theme: "summer", a: l("A backyard barbecue", "grill burgers smoke neighbors chairs ribs"), b: l("A picnic in the park", "blanket sandwiches ants grass basket shade") },
  { id: "s3", theme: "summer", a: h("Front row at an outdoor concert", "loud band singing stage crowd speakers"), b: l("An outdoor movie night", "screen blanket popcorn quiet stars film") },
  { id: "s4", theme: "summer", a: h("A day at a water park", "slides wet line splash sunscreen swimsuit"), b: h("A day at a roller coaster park", "scream drop line loop dizzy rides") },
  { id: "s5", theme: "summer", a: l("Fishing at dawn", "quiet boat hook bait patience worm"), b: h("Kayaking at sunset", "paddle orange arms splash river glow") },
  // First days
  { id: "f1", theme: "first day", a: l("The first day at a new job", "badge names desk boss nervous laptop"), b: l("The first day at a new school", "locker teacher lunch bus nervous backpack") },
  { id: "f2", theme: "first day", a: l("Moving into your first apartment", "boxes keys pizza rent empty mattress"), b: l("Moving into a college dorm", "roommate boxes posters bunk tiny parents") },
  { id: "f3", theme: "first day", a: l("The first date with a stranger", "nervous outfit awkward dinner small late"), b: l("Meeting your partner's parents", "nervous polite dinner gift manners impress") },
  { id: "f4", theme: "first day", a: l("Bringing home a new puppy", "chew leash accident tiny bark shoes"), b: l("Bringing home a new baby", "diaper sleepless tiny crying seat bottle") },
  { id: "f5", theme: "first day", a: h("Your very first surf lesson", "board wipeout waves wetsuit salt paddle"), b: h("Your very first ski lesson", "slope snow poles falling pizza lift") },
  // Home
  { id: "h1", theme: "home", a: l("A rainy Sunday on the couch", "blanket movie nap lazy tea pajamas"), b: l("A sick day in bed", "tissues soup fever nap blanket sneeze") },
  { id: "h2", theme: "home", a: l("Cooking dinner for twenty people", "pots oven stress huge family timing"), b: l("Cooking dinner for one", "leftovers pan easy quiet bowl noodles") },
  { id: "h3", theme: "home", a: l("Spring cleaning the whole house", "dust closets vacuum donate sneeze boxes"), b: l("Packing for a long vacation", "suitcase fold list forgot zipper socks") },
  { id: "h4", theme: "home", a: l("Hosting a game night", "snacks friends dice rules loud winner"), b: l("Hosting a birthday party for a toddler", "cake balloons sticky loud presents tears") },
  { id: "h5", theme: "home", a: h("Gardening in the morning", "dirt plants hose gloves weeds seeds"), b: h("Shoveling snow in the morning", "back driveway cold gloves heavy boots") },
  // Travel
  { id: "t1", theme: "travel", a: l("A long flight in the middle seat", "armrest elbows snack neck tiny headphones"), b: l("A long train ride by the window", "view scenery tracks quiet countryside rocking") },
  { id: "t2", theme: "travel", a: h("Exploring a busy street market", "stalls haggle spices crowd smells bags"), b: l("Exploring a quiet museum", "art paintings whisper statues feet guard") },
  { id: "t3", theme: "travel", a: h("Camping in the woods", "tent bugs fire bears marshmallow dark"), b: l("A weekend in a log cabin", "fireplace cozy wood cocoa blanket deck") },
  { id: "t4", theme: "travel", a: l("A cruise ship vacation", "buffet deck ocean cabin seasick pool"), b: h("A small sailboat trip", "wind ropes ocean seasick captain tiny") },
  { id: "t5", theme: "travel", a: h("Walking through a rainforest", "humid bugs green wet frogs vines"), b: h("Walking through a big city", "taxis noise lights buildings crowd feet") },
];

/** Suggested on the last screen. Handles checked on mannahydration.com, Dec 2026. */
export const PRODUCTS = {
  hydra: { name: "32 oz Hydra Bottle", path: "/products/32-oz-hydra" },
  leisure: { name: "40 oz Leisure Tumbler", path: "/products/40-oz-leisure-tumbler" },
} as const;
