// Every game on the hub page. `ready: false` shows "Coming soon".
export interface CatalogGame {
  id: string;
  name: string;
  type: string;
  min: number;
  max: number;
  minutes: number;
  effort: 1 | 2 | 3;
  ready: boolean;
  color: string;
  icon: string;
  blurb: string;
  order: number; // newest first when sorting by "Newest"
}

export const CATALOG: CatalogGame[] = [
  { id: "mole", name: "The Mole", type: "Social deduction", min: 4, max: 8, minutes: 15, effort: 1, ready: true, color: "#3c89a2", icon: "?", blurb: "Everyone describes the same moment. One player got a different one. Find the mole.", order: 1 },
  { id: "sip", name: "Sip Stories", type: "Bluffing", min: 3, max: 8, minutes: 15, effort: 1, ready: false, color: "#0d3541", icon: "“", blurb: "Write a fake answer to a strange fact, then spot the true one.", order: 2 },
  { id: "know", name: "Who Knows Me Best", type: "Friendship quiz", min: 3, max: 8, minutes: 20, effort: 1, ready: false, color: "#1c1c1c", icon: "◐", blurb: "One star answers about themselves. Everyone guesses. Who knows them best?", order: 3 },
  { id: "fusion", name: "Flavor Fusion", type: "Creative", min: 3, max: 8, minutes: 20, effort: 2, ready: false, color: "#2f6f86", icon: "✦", blurb: "Invent a flavor, name it, draw the label and pitch it to the room.", order: 4 },
  { id: "thirst", name: "Thirst Trap", type: "Trivia", min: 2, max: 10, minutes: 15, effort: 1, ready: false, color: "#1f5568", icon: "≋", blurb: "Fast team trivia with power-ups. The last round is about you.", order: 5 },
  { id: "pass", name: "Pass the Bottle", type: "Party mini-games", min: 3, max: 10, minutes: 15, effort: 2, ready: false, color: "#4a7a8c", icon: "◎", blurb: "Quick mini-games for everyone at once. The bottle holder scores double.", order: 6 },
  { id: "heist", name: "Hydration Heist", type: "Co-op puzzle", min: 2, max: 6, minutes: 12, effort: 3, ready: false, color: "#35505a", icon: "◇", blurb: "Work together to crack three vaults before the clock runs out.", order: 7 },
  { id: "daily", name: "Daily Drop", type: "Daily puzzle", min: 1, max: 1, minutes: 2, effort: 1, ready: false, color: "#0d3541", icon: "●", blurb: "One short puzzle a day for everyone. Keep your streak, earn points.", order: 8 },
];
