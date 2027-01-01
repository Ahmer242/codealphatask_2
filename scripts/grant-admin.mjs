import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

async function main() {
  loadEnv();
  const targetEmail = process.argv[2]?.trim().toLowerCase();
  const revoke = process.argv.includes('--revoke');

  if (!targetEmail || !targetEmail.includes('@')) {
    console.error('Usage: node scripts/grant-admin.mjs <user-email> [--revoke]');
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let page = 1;
  let foundUser = null;
  while (!foundUser) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    foundUser = data.users.find((u) => (u.email || '').toLowerCase() === targetEmail) || null;
    if (foundUser || data.users.length < 200) break;
    page += 1;
  }

  if (!foundUser) {
    console.error(`No Supabase Auth user found for email: ${targetEmail}`);
    process.exit(1);
  }

  const nextAppMeta = { ...(foundUser.app_metadata || {}) };
  if (revoke) {
    delete nextAppMeta.role;
    nextAppMeta.is_admin = false;
  } else {
    nextAppMeta.role = 'admin';
    nextAppMeta.is_admin = true;
  }

  const { data: updated, error: updateErr } = await admin.auth.admin.updateUserById(foundUser.id, {
    app_metadata: nextAppMeta,
  });

  if (updateErr || !updated.user) {
    throw new Error(updateErr?.message || 'Failed to update app_metadata');
  }

  console.log(
    revoke
      ? `Revoked admin app_metadata for ${targetEmail} (${updated.user.id}).`
      : `Granted admin app_metadata (role='admin') for ${targetEmail} (${updated.user.id}).`,
  );
}

main().catch((err) => {
  console.error('[grant-admin]', err instanceof Error ? err.message : err);
  process.exit(1);
});
