import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

async function main() {
  const sqlPath = path.resolve(__dirname, '../supabase/migrations/20261120100000_fl_p9_discriminator_taglines.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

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

  console.log('Connecting to Supabase...');
  await client.connect();

  console.log('Applying migration 20261120100000_fl_p9_discriminator_taglines.sql...');
  await client.query(sql);

  console.log('Verifying updated profiles with tagline:');
  const res = await client.query('SELECT id, display_name, tagline, handle FROM public.profiles ORDER BY created_at DESC;');
  console.log(res.rows);

  await client.end();
  console.log('Migration applied and verified successfully!');
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
