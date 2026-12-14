// Starts the local server so phones on the same wifi can join.
// The QR code has to carry this computer's network address: "localhost" on a
// phone means the phone itself.
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

const port = process.env.PORT ?? "8787";
const lan = Object.entries(networkInterfaces())
  .flatMap(([name, list]) => (list ?? []).map((a) => ({ name, ...a })))
  .filter((a) => a.family === "IPv4" && !a.internal && !/^(utun|bridge|vmnet|docker|awdl|llw)/.test(a.name))
  .sort((a, b) => Number(b.name.startsWith("en")) - Number(a.name.startsWith("en")))[0]?.address;
const origin = `http://${lan ?? "localhost"}:${port}`;

console.log(`\n  Manna Games\n  TV or laptop:  ${origin}\n  Phones:        scan the QR code (same wifi)\n`);
if (!lan) console.log("  No wifi address found, so phones can't join. Other tabs on this computer can.\n");

const child = spawn(
  "npx",
  ["wrangler", "dev", "--ip", "0.0.0.0", "--port", port, "--var", `PUBLIC_ORIGIN:${origin}`, "--show-interactive-dev-session=false"],
  { stdio: "inherit", cwd: fileURLToPath(new URL("..", import.meta.url)) },
);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
