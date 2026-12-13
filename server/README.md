# Neon Overdrive Room Server (server-authoritative)

Cloudflare Worker + Durable Objects. One DO per room code runs the
whole match simulation (`sim.js`, 20Hz): movement, bullets,
collisions, HP, PARRY/NOVA/WARP, AI bots, classic-mode mobs,
AFK brain, GOD gates, constellation effects (derived server-side
from skin id + level clamped 0-6), scoring, 5-minute timer,
settlement and rematch. Clients only send input intent — forged
position/HP fields are ignored.

- Owner (room creator, `?role=host`) controls settings/start/rematch
  and may always use own GOD; non-owner GOD only if `allowGod`.
- Owner leaving does NOT end the match: ownership transfers to the
  earliest connected human.
- Disconnects get a 60s reconnect grace: reconnect with
  `?role=client&resume=TOKEN` + `join{resume}` to rebind the same
  id/team/HP/K-D. During grace the AFK brain drives the slot
  (unless AFK is disabled for the match, then it idles).
- No new joins mid-match except resume (`mp_in_match`).
- Validation: 4KB message cap, input 40/s + other 10/s rate
  buckets (flood closes 4008), type allowlist, name/skin/cons
  sanitized, input magnitude clamped, stale seq dropped.

## Files

- `src/index.js` — Worker entry + `Room` Durable Object (protocol,
  sockets, rate limits, grace timers, persistence).
- `sim.js` — pure simulation, no Cloudflare globals; deterministic
  under a fake clock + seeded rng.
- `test.mjs` — `node server/test.mjs` (18 tests: sim + Room).

## Protocol (raw JSON, no envelope)

Connect `/room/<CODE>?role=host|client[&resume=TOKEN]`.
Server sends `__welcome{yourId,role,ownerId,auth:2,resumeToken}`
(provisional id; the token becomes yours on join) or
`__error{code:code-taken|room-not-found|room-full}`.

Client → server: `join{name,skin,cons,team?,resume?}`,
`settings{mode,aiCount,afkDisabled,allowGod}` (owner, lobby),
`start` (owner), `rematch` (owner, after finish),
`input{seq,mx,my,angle,shoot,afk?,god?}`, `skill{skill,angle}`,
`afk{on}`, `god{inv,ohk,cd}`, `leave`.

Server → client: `welcome{yourId,yourTeam,proto:3,auth:2,ownerId,
resumeToken,...}`, `lobby{players,scores,...,phase}`,
`start{seq,obstacles,players,teams,scores,matchStart,matchEnd,
remainMs,...}`, `state{tick,serverNow,players,bullets,enemies,
scores,finished,winner,result,remainMs,fx,auth:2}` at 20Hz,
`error{msgKey,msg,code}` for rejected joins.
Root `/` returns `Neon Overdrive room server OK auth2`.

## Hibernation / eviction

Idle lobby rooms run no timers and hibernate. Roster/settings/
scores/obstacles persist to DO storage on join/settings/start/
finish/leave and every ~5s during a match; socket attachments
carry id/role/token/loadout. On wake the room is rebuilt and an
active match resumes ticking — but bullets/enemies/cooldowns are
not persisted and hp/pos restore as of the last persist (≤5s
stale). A match whose clock ran out while evicted settles on wake.

## Deploy

```sh
cd server
npm install
npx wrangler deploy
```

Free-plan note: a 5-minute 6-player match is roughly 54k inbound
input frames + 36k outbound state frames (~2.9KB each) and 300s
of DO wall time. Watch the Cloudflare dashboard for daily caps.
