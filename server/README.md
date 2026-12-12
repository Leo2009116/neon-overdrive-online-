# Neon Overdrive Room Server

Cloudflare Worker + Durable Objects relay for Neon Overdrive multiplayer.
One Durable Object per room code; the host player's device still runs the
match, this server only relays messages and tracks presence (no NAT issues).

Free plan friendly: SQLite-backed DO class + WebSocket hibernation API.

## Deploy (one time)

1. Create a free Cloudflare account: https://dash.cloudflare.com/sign-up
2. Install Node.js, then in this `server/` folder:

   ```sh
   npm install
   npx wrangler login
   npx wrangler deploy
   ```

3. Wrangler prints your worker URL, e.g.
   `https://neon-overdrive.<your-account>.workers.dev`
4. In `../net.js`, replace the placeholder:

   ```js
   SERVER_URL: "wss://neon-overdrive.<account>.workers.dev",
   ```

   with your real subdomain, bump `VERSION` in `../index.html` and
   `../sw.js`, and push. Until then the game falls back to PeerJS P2P.

## Check it works

Open `https://neon-overdrive.<your-account>.workers.dev/` in a browser —
it should say `Neon Overdrive room server OK`.

Game clients connect to `wss://.../room/<CODE>?role=host|client`.

## Limits (free plan, plenty for this game)

- 100k Worker requests/day; WebSocket messages inside a DO are cheap.
- Room cap: 6 players (host + 5), enforced in `src/index.js`.
- If the host disconnects, the room closes for everyone (host-authoritative).
