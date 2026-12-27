# Architecture — Krikbuzz Live

```mermaid
flowchart LR
    Client["Client / PWA<br/>(React 18 + Vite + vite-plugin-pwa<br/>Offline snapshot + since=seq replay)"]
    Server["Express + ws Server<br/>(Single Render Web Service<br/>REST API, WS hub, 3s simulator)"]
    PG[("Neon PostgreSQL<br/>(users, matches, balls,<br/>predictions, chat_messages)")]
    Redis[("Upstash Redis<br/>(chat rate limit 5/10s +<br/>G1 pub/sub fan-out sync)")]
    Gemini["Gemini API<br/>(async commentary, grounded<br/>Ask the match, 422 moderation)"]

    Client <-->|"HTTPS REST + WSS /ws"| Server
    Server <-->|"SQL + FOR UPDATE lock"| PG
    Server <-->|"INCR/TTL + Pub/Sub"| Redis
    Server <-->|"JSON-grounded prompts"| Gemini
```

![Krikbuzz Live Architecture](docs/architecture.png)

## Database Schema Highlights
- `users`: `id`, `email UNIQUE`, `password_hash`, `name`, `role CHECK ('fan','admin')`
- `matches`: `id PRIMARY KEY`, `title`, `team_a`, `team_b`, `status`, `cycle_num`, `current_innings`, `current_over`, `target_runs`
- `balls`: `match_id`, `seq` (`UNIQUE(match_id, seq)`), `cycle_num`, `innings`, `over_num`, `ball_in_over`, `is_legal`, `runs_scored`, `extras_type`, `is_wicket`, `batter`, `bowler`, `event_text`, `commentary`
- `predictions`: `match_id`, `user_id`, `cycle_num`, `innings`, `over_num` (`UNIQUE(match_id, user_id, cycle_num, innings, over_num)`), `bucket`, `points_awarded`
- `chat_messages`: `match_id`, `user_id`, `user_name`, `text`, `created_at`

### Atomic `seq` & Cycle Rollover
Every delivery acquires a row lock (`SELECT ... FROM matches WHERE id = $1 FOR UPDATE`) inside a Postgres transaction before computing `COALESCE(MAX(seq), 0) + 1`. This prevents race collisions between the 3s simulator interval and manual admin `POST /api/matches/:id/simulate`. When a match finishes, `cycle_num` increments so `seq` stays monotonically increasing globally while predictions reset cleanly without stale uniqueness lockouts.

## Race-Condition-Free Reconnect Replay
When a client connects to `/ws?matchId=<id>&since=<seq>`:
1. Register socket in `state = 'replaying'` with an in-memory `buffer`.
2. Query Postgres for `seq > since ORDER BY seq ASC`.
3. Send missed balls while tracking `lastSentSeq`.
4. Sort and flush `buffer` events strictly where `event.seq > lastSentSeq`.
5. Transition socket to `state = 'live'`.

New balls are always broadcast to live sockets **before** async Gemini commentary is generated.

## Grounded AI & Quota Protection
- **Commentary:** Fire-and-forget after WS broadcast; only calls Gemini when `connectedClients > 0`, otherwise falls back to deterministic commentary.
- **Moderation:** Fast deterministic profanity pre-check + Gemini JSON classifier allowing passionate cricket banter.
- **Ask the match:** All math (`score`, `wickets`, `overs`, `runRate`, `topScorer`, `topWicketTaker`, `last5Overs`) is computed server-side from Postgres rows and passed as compact JSON. Gemini never computes stats or reads raw chat.

## What Breaks First at 100,000 Fans?
1. **Single-process WebSocket fan-out & memory:** One Node.js event loop holding 100k TLS WS sockets hits file-descriptor/RAM limits and JSON serialization CPU saturation. *Fix:* Horizontal WS gateway nodes behind a load balancer using Redis Pub/Sub (or NATS/Kafka) to fan out a single serialized payload per ball.
2. **DB read storm on reconnects:** If 100k clients drop and reconnect at once with `?since=<seq>`, Postgres gets hammered with replay queries. *Fix:* Cache the last N balls per match in Redis sorted sets / streams (`XREAD`) and add jittered exponential backoff on the client.
3. **LLM rate limits & latency:** Per-message Gemini moderation and per-question Q&A exhaust RPM/RPD quotas immediately. *Fix:* Queue moderation asynchronously or use a fast local classifier, cache identical `/ask` answers per `seq`, and enforce per-IP/user quotas.
