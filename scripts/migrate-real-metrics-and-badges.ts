import { Client } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  const password = process.env.SUPABASE_DB_PASSWORD;
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  const ref = supabaseUrl.replace(/^https:\/\//, '').split('.')[0];
  if (!password || !ref) {
    throw new Error('Missing SUPABASE_DB_PASSWORD or EXPO_PUBLIC_SUPABASE_URL in environment');
  }

  const client = new Client({
    host: `db.${ref}.supabase.co`,
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  console.log('Connected to Supabase PostgreSQL database.');

  const sqlPath = path.join(__dirname, '../supabase/migrations/20261119070000_fl_p6_real_metrics_and_badge_triggers.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  console.log('Applying migration 20261119070000_fl_p6_real_metrics_and_badge_triggers.sql...');
  await client.query(sql);

  console.log('Migration applied successfully!');
  await client.end();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
