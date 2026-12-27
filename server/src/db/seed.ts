import bcrypt from 'bcryptjs';
import { pool, runSchema } from './pool.js';
import { env } from '../config/env.js';

export async function seedDatabase(): Promise<void> {
  await runSchema();

  await pool.query(
    `INSERT INTO matches (id, title, team_a, team_b, status, cycle_num, current_innings, current_over, target_runs)
     VALUES ($1, $2, $3, $4, 'live', 1, 1, 1, NULL)
     ON CONFLICT (id) DO NOTHING`,
    ['demo', 'India vs Australia — Live T20', 'IND', 'AUS']
  );

  const adminHash = await bcrypt.hash(env.ADMIN_SEED_PASSWORD, 10);
  await pool.query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET
       password_hash = EXCLUDED.password_hash,
       role = 'admin'`,
    [env.ADMIN_SEED_EMAIL.toLowerCase(), adminHash, 'Match Admin']
  );

  const fanHash = await bcrypt.hash(env.FAN_SEED_PASSWORD, 10);
  await pool.query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, 'fan')
     ON CONFLICT (email) DO UPDATE SET
       password_hash = EXCLUDED.password_hash,
       role = 'fan'`,
    [env.FAN_SEED_EMAIL.toLowerCase(), fanHash, 'Demo Fan']
  );
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.ts');
if (isDirectRun) {
  seedDatabase()
    .then(() => {
      console.log('[seed] completed');
      return pool.end();
    })
    .catch((err) => {
      console.error('[seed] failed:', err);
      process.exit(1);
    });
}
