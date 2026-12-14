// A minimal phone, used by the bots and the end-to-end test.
export async function connectPlayer(base, code, name, token) {
  const ws = new WebSocket(`${base.replace(/^http/, "ws")}/parties/room/${code}`);
  const states = new Set();
  const closes = new Set();
  let asked = false;
  const client = {
    id: null, token: null, state: null, errors: [], ws,
    send: (m) => ws.send(JSON.stringify(m)),
    onState: (fn) => states.add(fn),
    onClose: (fn) => closes.add(fn),
    /** Resolves when a state matches, or fails loudly. */
    until: (test, label, ms = 20000) =>
      new Promise((resolve, reject) => {
        if (client.state && test(client.state)) return resolve(client.state);
        const timer = setTimeout(() => reject(new Error(`${name}: timed out waiting for ${label}`)), ms);
        const check = (s) => {
          if (!test(s)) return;
          clearTimeout(timer);
          states.delete(check);
          resolve(s);
        };
        states.add(check);
      }),
  };
  await new Promise((resolve, reject) => {
    ws.onerror = () => reject(new Error(`Can't reach ${base}. Is \`npm run dev\` running?`));
    ws.onclose = (e) => {
      for (const fn of closes) fn(e);
      reject(new Error(`Room ${code}: ${e.reason || e.code}`));
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === "peek" && !asked) {
        asked = true;
        if (token) client.send({ t: "rejoin", token });
        else {
          const colors = ["lagoon", "sunny", "coral", "lavender", "mint", "blush", "tangerine", "cloud"];
          client.send({ t: "join", name, color: colors.findLast((c) => !m.taken.includes(c)) });
        }
      }
      if (m.t === "joined") {
        client.id = m.playerId;
        client.token = m.token;
        resolve();
      }
      if (m.t === "error") {
        client.errors.push(m.message);
        if (!client.id) reject(new Error(m.message));
      }
      if (m.t === "state") {
        client.state = m;
        for (const fn of [...states]) fn(m);
      }
    };
  });
  return client;
}
