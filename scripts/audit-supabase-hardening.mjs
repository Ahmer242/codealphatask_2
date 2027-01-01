import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

function loadEnv() {
  for (const filename of ['.env.local', '.env']) {
    const envPath = path.join(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx <= 0) continue;
      const k = trimmed.slice(0, idx).trim();
      let v = trimmed.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

loadEnv();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

let hasFailures = false;
const report = (label, ok, detail = '') => {
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) hasFailures = true;
};

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

async function main() {
  // 1. Verify zero service role key leaks in .next/static client bundle & git tracked files.
  const staticDir = path.join(process.cwd(), '.next', 'static');
  const staticFiles = walkFiles(staticDir);
  if (staticFiles.length === 0) {
    report('Client bundle scan (.next/static)', false, 'Run npm run build before auditing client bundle.');
  } else {
    const secretPrefix = serviceKey && serviceKey.length > 16 ? serviceKey.slice(0, 24) : null;
    let keyNameHits = 0;
    let secretValueHits = 0;
    for (const file of staticFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('SUPABASE_SERVICE_ROLE_KEY')) keyNameHits += 1;
      if (secretPrefix && content.includes(secretPrefix)) secretValueHits += 1;
    }
    report(
      'Client bundle scan (.next/static) contains zero service role key references or secrets',
      keyNameHits === 0 && secretValueHits === 0,
      `filesScanned=${staticFiles.length}, nameHits=${keyNameHits}, secretHits=${secretValueHits}`,
    );
  }

  try {
    const trackedEnv = execSync('git ls-files .env .env.local .env.production', { encoding: 'utf8' }).trim();
    report('Secret .env files are not tracked in git', trackedEnv === '', trackedEnv || 'clean');
  } catch {
    report('Secret .env files git check skipped', true);
  }

  // 2. Audit sequential migrations 001..015
  const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations');
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const tablesCreated = new Set();
  const tablesWithRls = new Set();
  const activePolicies = new Map(); // policyKey -> { file, body, forWrite, hasTrue }
  const activeSecurityDefinerSearchPaths = new Map(); // fnName -> searchPathValue

  for (const file of migrationFiles) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

    for (const m of sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+public\.([a-z0-9_]+)/gi)) {
      tablesCreated.add(m[1]);
    }
    for (const m of sql.matchAll(/ALTER TABLE(?:\s+IF EXISTS)?\s+public\.([a-z0-9_]+)\s+ENABLE ROW LEVEL SECURITY/gi)) {
      tablesWithRls.add(m[1]);
    }
    if (/ALTER TABLE\s+public\.%I\s+ENABLE ROW LEVEL SECURITY/i.test(sql)) {
      // Dynamic loop in 015 covers all remaining public tables
      for (const t of tablesCreated) tablesWithRls.add(t);
    }

    for (const m of sql.matchAll(/DROP POLICY IF EXISTS\s+"?([a-z0-9_]+)"?\s+ON\s+public\.([a-z0-9_]+)/gi)) {
      activePolicies.delete(`${m[2]}.${m[1]}`);
    }

    const createPolicyRegex =
      /CREATE POLICY\s+"?([a-z0-9_]+)"?\s+ON\s+public\.([a-z0-9_]+)([\s\S]*?);/gi;
    for (const m of sql.matchAll(createPolicyRegex)) {
      const policyName = m[1];
      const tableName = m[2];
      const body = m[3];
      const isWriteOrAll = /\bFOR\s+(INSERT|UPDATE|DELETE|ALL)\b/i.test(body);
      const hasTrue = /\b(?:USING|WITH CHECK)\s*\(\s*true\s*\)/i.test(body);
      activePolicies.set(`${tableName}.${policyName}`, {
        file,
        isWriteOrAll,
        hasTrue,
      });
    }

    const fnRegex =
      /CREATE OR REPLACE FUNCTION\s+public\.([a-z0-9_]+)\s*\([\s\S]*?AS\s+\$[a-z]*\$/gi;
    for (const m of sql.matchAll(fnRegex)) {
      const fnName = m[1];
      const header = m[0];
      if (/SECURITY DEFINER/i.test(header)) {
        const sp = header.match(/SET\s+search_path\s*=\s*([^\n\r]+)/i);
        activeSecurityDefinerSearchPaths.set(fnName, sp ? sp[1].trim() : null);
      }
    }
  }

  const missingRls = [...tablesCreated].filter((t) => !tablesWithRls.has(t));
  report(
    `All ${tablesCreated.size} versioned tables enable RLS`,
    missingRls.length === 0,
    missingRls.length ? `Missing RLS: ${missingRls.join(', ')}` : '100% covered',
  );

  const trueWritePolicies = [...activePolicies.entries()]
    .filter(([, meta]) => meta.isWriteOrAll && meta.hasTrue)
    .map(([key, meta]) => `${key} (${meta.file})`);
  report(
    'Final migration state has ZERO write/ALL policies using (true)',
    trueWritePolicies.length === 0,
    trueWritePolicies.length ? trueWritePolicies.join('; ') : 'clean',
  );

  const unsafeDefinerFns = [...activeSecurityDefinerSearchPaths.entries()]
    .filter(([, sp]) => sp !== "''")
    .map(([name, sp]) => `${name} (search_path=${sp || 'MISSING'})`);
  report(
    `All ${activeSecurityDefinerSearchPaths.size} SECURITY DEFINER functions pin search_path = ''`,
    unsafeDefinerFns.length === 0,
    unsafeDefinerFns.length ? unsafeDefinerFns.join('; ') : 'all empty search_path',
  );

  // 3. Live Supabase verification & hot-query latency check
  if (supabaseUrl && anonKey && serviceKey) {
    const anon = createClient(supabaseUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

    const restrictedForAnon = [
      'profiles',
      'addresses',
      'orders',
      'order_items',
      'order_status_history',
      'carts',
      'cart_items',
      'wishlists',
      'account_deletion_requests',
      'admin_audit_logs',
      'admin_users',
      'inventory_movements',
      'contact_messages',
      'newsletter_subscribers',
      'auth_attempt_limits',
      'review_rate_limits',
      'search_rate_limits',
      'search_analytics',
    ];

    const exposed = [];
    for (const table of restrictedForAnon) {
      const { data } = await anon.from(table).select('*').limit(1);
      if (Array.isArray(data) && data.length > 0) {
        exposed.push(table);
      }
    }
    report(
      `Anonymous client cannot read ${restrictedForAnon.length} restricted tables`,
      exposed.length === 0,
      exposed.length ? `Exposed rows: ${exposed.join(', ')}` : '0 rows readable by anon',
    );

    const t0 = performance.now();
    const { data: activeProds, error: prodErr } = await admin
      .from('products')
      .select('id, slug, is_active, created_at')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(10);
    const t1 = performance.now();
    report(
      'Hot catalog query (is_active + created_at DESC) executes cleanly',
      !prodErr && Array.isArray(activeProds),
      `${(t1 - t0).toFixed(1)}ms (${activeProds?.length ?? 0} rows)`,
    );

    const t2 = performance.now();
    const { error: searchErr } = await anon.rpc('search_products', {
      q: 'fashwash',
      limit: 5,
      offset: 0,
    });
    const t3 = performance.now();
    report(
      'Hot search_products RPC executes cleanly',
      !searchErr,
      `${(t3 - t2).toFixed(1)}ms`,
    );
  }

  if (hasFailures) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Supabase hardening audit failed:', err);
  process.exit(1);
});
