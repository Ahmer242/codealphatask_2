import fs from 'node:fs';
import path from 'node:path';

function loadEnv() {
  for (const filename of ['.env.local', '.env']) {
    const envPath = path.join(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let val = trimmed.slice(eqIndex + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  }
}

loadEnv();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

function mapPropertyToTs(prop) {
  if (!prop) return 'unknown';
  if (prop.type === 'array') {
    if (prop.items?.type === 'integer' || prop.items?.type === 'number') return 'number[]';
    if (prop.items?.type === 'boolean') return 'boolean[]';
    return 'string[]';
  }
  switch (prop.type) {
    case 'integer':
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'object':
      return 'Json';
    case 'string':
      return 'string';
    default:
      if (prop.format === 'jsonb' || prop.format === 'json') return 'Json';
      return 'string';
  }
}

function pascalCase(name) {
  return name
    .split(/[_-]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');
}

async function main() {
  const res = await fetch(`${supabaseUrl}/rest/v1/?apikey=${serviceKey}`, {
    headers: { Authorization: `Bearer ${serviceKey}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch OpenAPI schema: ${res.status}`);
  }
  const openapi = await res.json();
  const defs = openapi.definitions || {};

  // Supplement schema definitions for tables added in P17/P18 if migrations aren't applied yet.
  if (!defs.form_rate_limits) {
    defs.form_rate_limits = {
      required: ['key_hash', 'window_started_at', 'attempt_count'],
      properties: {
        key_hash: { type: 'string' },
        window_started_at: { type: 'string' },
        attempt_count: { type: 'integer' },
      },
    };
  }
  if (!defs.order_submission_limits) {
    defs.order_submission_limits = {
      required: ['ip_hash', 'window_started_at', 'request_count'],
      properties: {
        ip_hash: { type: 'string' },
        window_started_at: { type: 'string' },
        request_count: { type: 'integer' },
      },
    };
  }

  // Merge P17 contact/newsletter columns cleanly so TypeScript reflects both live + 014 schema.
  if (defs.contact_messages?.properties && !defs.contact_messages.properties.phone) {
    defs.contact_messages.properties.phone = { type: 'string' };
  }
  if (defs.newsletter_subscribers?.properties) {
    const nlProps = defs.newsletter_subscribers.properties;
    nlProps.status ??= { type: 'string' };
    nlProps.consent_given ??= { type: 'boolean', default: false };
    nlProps.consent_text ??= { type: 'string' };
    nlProps.consented_at ??= { type: 'string' };
    nlProps.confirmed_at ??= { type: 'string' };
    nlProps.unsubscribed_at ??= { type: 'string' };
    nlProps.confirm_token ??= { type: 'string' };
    nlProps.confirm_expires_at ??= { type: 'string' };
    nlProps.unsubscribe_token ??= { type: 'string' };
    nlProps.updated_at ??= { type: 'string', default: 'now()' };
  }

  const tableNames = Object.keys(defs).sort();
  const lines = [
    '// Generated from live Supabase OpenAPI schema + pending versioned migrations (001..015).',
    '// Regenerate anytime with: npm run db:types (or npx supabase gen types typescript --project-id <ref> > types/supabase.ts)',
    '',
    'export type Json =',
    '  | string',
    '  | number',
    '  | boolean',
    '  | null',
    '  | { [key: string]: Json | undefined }',
    '  | Json[];',
    '',
    'export interface Database {',
    '  public: {',
    '    Tables: {',
  ];

  for (const table of tableNames) {
    const def = defs[table];
    const props = def.properties || {};
    const required = new Set(def.required || []);
    const propNames = Object.keys(props);

    lines.push(`      ${table}: {`);
    lines.push('        Row: {');
    for (const col of propNames) {
      const tsType = mapPropertyToTs(props[col]);
      const nullable = required.has(col) ? '' : ' | null';
      lines.push(`          ${col}: ${tsType}${nullable};`);
    }
    lines.push('        };');

    lines.push('        Insert: {');
    for (const col of propNames) {
      const p = props[col];
      const tsType = mapPropertyToTs(p);
      const hasDefault = p.default !== undefined;
      const optional = hasDefault || !required.has(col);
      const nullable = !required.has(col) ? ' | null' : '';
      lines.push(`          ${col}${optional ? '?' : ''}: ${tsType}${nullable};`);
    }
    lines.push('        };');

    lines.push('        Update: {');
    for (const col of propNames) {
      const tsType = mapPropertyToTs(props[col]);
      const nullable = required.has(col) ? '' : ' | null';
      lines.push(`          ${col}?: ${tsType}${nullable};`);
    }
    lines.push('        };');
    lines.push('      };');
  }

  lines.push('    };');
  lines.push('    Views: Record<string, never>;');
  lines.push('    Functions: {');
  lines.push('      is_admin: { Args: Record<string, never>; Returns: boolean };');
  lines.push('      reviews_require_purchase: { Args: Record<string, never>; Returns: boolean };');
  lines.push('      expire_stale_carts: { Args: Record<string, never>; Returns: number };');
  lines.push('      search_products: { Args: { q: string; limit?: number; offset?: number }; Returns: Json[] };');
  lines.push('      consume_order_inventory: { Args: { p_items: Json; p_reference?: string | null }; Returns: Json };');
  lines.push('      restore_order_inventory: { Args: { p_items: Json; p_reason?: string; p_reference?: string | null }; Returns: undefined };');
  lines.push('      create_order: { Args: { p_user_id: string | null; p_guest_token_hash: string | null; p_shipping_address: Json; p_items: Json; p_payment_method: string; p_coupon_code?: string | null; p_notes?: string | null; p_idempotency_key?: string | null; p_tracker_id?: string | null }; Returns: Json };');
  lines.push('      cancel_order: { Args: { p_order_id: string; p_actor_id?: string | null; p_reason?: string | null }; Returns: Json };');
  lines.push('      consume_form_rate_limit: { Args: { p_key_hash: string; p_window_seconds?: number; p_max_attempts?: number }; Returns: boolean };');
  lines.push('      consume_order_submission_limit: { Args: { p_ip_hash: string; p_window_seconds: number; p_max_requests: number }; Returns: boolean };');
  lines.push('      consume_review_submission_limit: { Args: { p_key_hash: string; p_window_seconds?: number; p_max_requests?: number }; Returns: boolean };');
  lines.push('      consume_search_rate_limit: { Args: { p_ip_hash: string; p_window_seconds: number; p_max_requests: number }; Returns: boolean };');
  lines.push('    };');
  lines.push('    Enums: Record<string, never>;');
  lines.push('  };');
  lines.push('}');
  lines.push('');
  lines.push('export type Tables<T extends keyof Database[\'public\'][\'Tables\']> =');
  lines.push('  Database[\'public\'][\'Tables\'][T][\'Row\'];');
  lines.push('export type TablesInsert<T extends keyof Database[\'public\'][\'Tables\']> =');
  lines.push('  Database[\'public\'][\'Tables\'][T][\'Insert\'];');
  lines.push('export type TablesUpdate<T extends keyof Database[\'public\'][\'Tables\']> =');
  lines.push('  Database[\'public\'][\'Tables\'][T][\'Update\'];');
  lines.push('');

  for (const table of tableNames) {
    lines.push(`export type ${pascalCase(table)}Row = Tables<'${table}'>;`);
  }
  lines.push('');

  const outPath = path.join(process.cwd(), 'types', 'supabase.ts');
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log(`Generated ${outPath} covering ${tableNames.length} public tables.`);
}

main().catch((err) => {
  console.error('Failed generating Supabase types:', err);
  process.exit(1);
});
