// scripts/check-slugs.js
// Simple script to list product slugs from Supabase using REST API
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function readEnvLocal() {
  const envPath = path.join(__dirname, '..', '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const txt = fs.readFileSync(envPath, 'utf8');
  const lines = txt.split(/\r?\n/);
  const out = {};
  for (const l of lines) {
    const m = l.match(/^\s*([^=#]+)=\s*(?:"([^"]*)"|'([^']*)'|([^#]*))\s*(?:#.*)?$/);
    if (m) {
      out[m[1].trim()] = (m[2] ?? m[3] ?? m[4] ?? '').trim();
    }
  }
  return out;
}

async function main() {
  const env = readEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local');
    process.exit(1);
  }

  const restUrl = `${url.replace(/\/+$/,'')}/rest/v1/products?select=slug,name,base_price&order=created_at.desc&limit=20`;

  try {
    const res = await fetch(restUrl, {
      headers: {
        apikey: anon,
        Authorization: `Bearer ${anon}`,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      const body = await res.text();
      console.error('Supabase REST error', res.status, body);
      process.exit(2);
    }

    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) {
      console.log('No products returned from Supabase (check DB or keys)');
      return;
    }

    console.log('Products (up to 20):');
    for (const p of data) {
      console.log(`- ${p.slug} — ${p.name} — $${p.base_price}`);
    }
  } catch (err) {
    console.error('Failed to fetch products:', err);
    process.exit(3);
  }
}

main();
