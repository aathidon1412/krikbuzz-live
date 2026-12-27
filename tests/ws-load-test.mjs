import WebSocket from 'ws';

const WS_BASE = process.argv[2] || 'ws://localhost:4000';
const HTTP_BASE = WS_BASE.replace(/^ws:/, 'http:').replace(/^wss:/, 'https:');
const MATCH_ID = 'demo';
const CLIENT_COUNT = 50;

async function fetchJson(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function main() {
  const ballsData = await fetchJson(`${HTTP_BASE}/api/matches/${MATCH_ID}/balls?since=0`);
  const existing = ballsData.balls || [];
  const startSeq = existing.length > 0 ? existing[existing.length - 1].seq : 0;

  console.log(`Connecting ${CLIENT_COUNT} WS clients to ${WS_BASE}/ws?matchId=${MATCH_ID}&since=${startSeq}`);

  const receivedAt = new Map();
  let firstSeq = null;
  let firstTime = null;

  const sockets = [];
  await new Promise((resolve, reject) => {
    let opened = 0;
    const timeout = setTimeout(() => reject(new Error('Timed out opening 50 WS connections')), 15000);

    for (let i = 0; i < CLIENT_COUNT; i++) {
      const ws = new WebSocket(`${WS_BASE}/ws?matchId=${MATCH_ID}&since=${startSeq}`);
      sockets.push(ws);

      ws.on('open', () => {
        opened += 1;
        if (opened === CLIENT_COUNT) {
          clearTimeout(timeout);
          resolve();
        }
      });

      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball' && msg.seq > startSeq) {
          const now = Date.now();
          if (firstSeq === null) {
            firstSeq = msg.seq;
            firstTime = now;
          }
          if (msg.seq === firstSeq && !receivedAt.has(i)) {
            receivedAt.set(i, now);
          }
        }
      });

      ws.on('error', (err) => {
        console.error(`Client ${i} error:`, err.message);
      });
    }
  });

  console.log(`All ${CLIENT_COUNT} clients connected. Waiting for next live ball (seq > ${startSeq})...`);

  await new Promise((resolve, reject) => {
    const startWait = Date.now();
    const check = setInterval(() => {
      if (receivedAt.size === CLIENT_COUNT) {
        clearInterval(check);
        resolve();
      } else if (Date.now() - startWait > 15000) {
        clearInterval(check);
        reject(new Error(`Only ${receivedAt.size}/${CLIENT_COUNT} clients received seq #${firstSeq}`));
      }
    }, 50);
  });

  const times = Array.from(receivedAt.values());
  const spreadMs = Math.max(...times) - firstTime;
  console.log(`PASS fan-out: ${CLIENT_COUNT}/${CLIENT_COUNT} received ball seq #${firstSeq} within ${spreadMs}ms`);
  if (spreadMs >= 1000) {
    throw new Error(`Fan-out spread ${spreadMs}ms exceeded 1000ms SLA`);
  }

  for (const ws of sockets) ws.close();

  // Reconnect replay test
  console.log(`Testing reconnect replay from seq #${startSeq}...`);
  const replaySeen = [];
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=${MATCH_ID}&since=${startSeq}`);
    const timer = setTimeout(() => {
      ws.close();
      resolve();
    }, 2000);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        replaySeen.push(msg.seq);
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  const unique = new Set(replaySeen);
  const strictlyOrdered = replaySeen.every((s, idx) => s > startSeq && (idx === 0 || s > replaySeen[idx - 1]));
  if (replaySeen.length === 0 || unique.size !== replaySeen.length || !strictlyOrdered) {
    throw new Error(`Replay test failed: seen=${JSON.stringify(replaySeen)}`);
  }
  console.log(`PASS replay: received ${replaySeen.length} missed ball(s) strictly ordered with zero duplicates`);
}

main().catch((err) => {
  console.error('WS load test FAILED:', err);
  process.exit(1);
});
