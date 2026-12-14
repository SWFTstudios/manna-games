import type { Room } from "./room.ts";

// Bindings and vars from wrangler.jsonc.
export interface Env {
  Room: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
  CREATE_LIMIT: RateLimit;
  PUBLIC_ORIGIN: string;
  SHOP_URL: string;
}
