import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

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

function parseCsvLine(line) {
  const cells = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseCsv(content) {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error('CSV must include header row and at least one data row.');
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line, index) => {
    const values = parseCsvLine(line);
    const record = {};
    headers.forEach((header, idx) => {
      record[header] = values[idx] ?? '';
    });
    return { rowNumber: index + 2, record };
  });
}

const optionalNonNegNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().finite().min(0).nullable(),
);

const csvRowSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(180)
      .regex(/^[a-z0-9-]+$/, 'slug must contain lowercase letters, numbers, and hyphens'),
    name: z.string().trim().min(1).max(200),
    brand: z.string().trim().min(1).max(120).default('MIVESSORA'),
    category: z.string().trim().min(1).max(120),
    short_desc: z.string().trim().max(500).default(''),
    description: z.string().trim().min(1).max(10_000),
    base_price: z.coerce.number().finite().min(0),
    compare_price: optionalNonNegNumber,
    is_active: z
      .string()
      .trim()
      .transform((v) => v.toLowerCase() === 'true')
      .default(false),
    sku: z.string().trim().min(1).max(100),
    size: z.string().trim().min(1).max(80).default('One Size'),
    variant_price: z.coerce.number().finite().min(0),
    variant_compare_price: optionalNonNegNumber,
    inventory_count: z.coerce.number().int().min(0),
    image_url: z.string().trim().max(500).optional().default('/placeholder.png'),
    image_alt: z.string().trim().max(240).optional().default(''),
    benefits: z.string().trim().optional().default(''),
    ingredients: z.string().trim().max(4000).optional().default(''),
    how_to_use: z.string().trim().max(2000).optional().default(''),
    skin_types: z.string().trim().optional().default(''),
    volume: z.string().trim().max(200).optional().default(''),
    ph: z.string().trim().max(200).optional().default(''),
    shelf_life: z.string().trim().max(300).optional().default(''),
    certifications: z.string().trim().optional().default(''),
    warnings: z.string().trim().max(2000).optional().default(''),
  })
  .refine((r) => r.compare_price === null || r.compare_price >= r.base_price, {
    message: 'compare_price must be >= base_price',
  })
  .refine((r) => r.variant_compare_price === null || r.variant_compare_price >= r.variant_price, {
    message: 'variant_compare_price must be >= variant_price',
  });

function splitPipeList(raw) {
  return raw
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main() {
  loadEnv();
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const fileArgIndex = args.indexOf('--file');
  const csvPath =
    fileArgIndex >= 0 && args[fileArgIndex + 1]
      ? path.resolve(args[fileArgIndex + 1])
      : path.join(process.cwd(), 'docs', 'catalog-import-template.csv');

  if (!fs.existsSync(csvPath)) {
    throw new Error(`CSV file not found: ${csvPath}`);
  }

  const parsedRows = parseCsv(fs.readFileSync(csvPath, 'utf8'));
  const validated = [];
  for (const { rowNumber, record } of parsedRows) {
    const result = csvRowSchema.safeParse(record);
    if (!result.success) {
      const msg = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Row ${rowNumber} invalid: ${msg}`);
    }
    validated.push(result.data);
  }

  if (dryRun) {
    console.log(`[dry-run] Validated ${validated.length} catalog CSV row(s) from ${csvPath}.`);
    for (const r of validated) {
      console.log(` - ${r.slug} (sku=${r.sku}, active=${r.is_active}, price=Rs.${r.base_price})`);
    }
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let imported = 0;
  for (const row of validated) {
    const { data: product, error: prodErr } = await supabase
      .from('products')
      .upsert(
        {
          slug: row.slug.toLowerCase(),
          name: row.name,
          brand: row.brand,
          category: row.category,
          short_desc: row.short_desc,
          description: row.description,
          base_price: row.base_price,
          compare_price: row.compare_price,
          is_active: row.is_active,
          benefits: splitPipeList(row.benefits),
          ingredients: row.ingredients,
          how_to_use: row.how_to_use,
          skin_types: splitPipeList(row.skin_types),
          volume: row.volume,
          ph: row.ph,
          shelf_life: row.shelf_life,
          certifications: splitPipeList(row.certifications),
          warnings: row.warnings,
        },
        { onConflict: 'slug' },
      )
      .select('id, slug')
      .single();

    if (prodErr || !product) {
      throw new Error(`Product upsert failed for ${row.slug}: ${prodErr?.message}`);
    }

    const { error: varErr } = await supabase.from('product_variants').upsert(
      {
        product_id: product.id,
        sku: row.sku,
        size: row.size,
        price: row.variant_price,
        compare_price: row.variant_compare_price,
        inventory_count: row.inventory_count,
        is_available: true,
      },
      { onConflict: 'sku' },
    );
    if (varErr) {
      throw new Error(`Variant upsert failed for SKU ${row.sku}: ${varErr.message}`);
    }

    const imageUrl = row.image_url || '/placeholder.png';
    const { count: imgCount } = await supabase
      .from('product_images')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', product.id);

    if ((imgCount ?? 0) === 0) {
      const { error: imgErr } = await supabase.from('product_images').insert({
        product_id: product.id,
        url: imageUrl,
        alt: row.image_alt || `${row.name} image`,
        position: 0,
        is_primary: true,
      });
      if (imgErr) {
        throw new Error(`Image insert failed for ${row.slug}: ${imgErr.message}`);
      }
    }

    imported += 1;
  }

  console.log(`Successfully imported ${imported} catalog row(s) from ${csvPath}.`);
}

main().catch((err) => {
  console.error('[import-catalog-csv]', err instanceof Error ? err.message : err);
  process.exit(1);
});
