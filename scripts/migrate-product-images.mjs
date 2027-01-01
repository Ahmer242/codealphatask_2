import { createHash } from 'node:crypto';
import sharp from 'sharp';
import nextEnv from '@next/env';
import { createClient } from '@supabase/supabase-js';

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const bucketName = 'product-images';
const maxBytes = 5 * 1024 * 1024;
const cacheControl = '31536000, immutable';
const applyChanges = process.argv.includes('--apply');
if (applyChanges && process.argv.includes('--dry-run')) {
  console.error('Choose either --dry-run or --apply, not both.');
  process.exit(2);
}
const acceptedFlags = new Set(['--apply', '--dry-run']);
const unexpectedFlags = process.argv.slice(2).filter((argument) => !acceptedFlags.has(argument));

if (unexpectedFlags.length > 0) {
  console.error(`Unsupported argument(s): ${unexpectedFlags.join(', ')}`);
  process.exit(2);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and server-only SUPABASE_SERVICE_ROLE_KEY are required.');
  process.exit(2);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function deriveUuid(seed) {
  const bytes = createHash('sha256').update(seed).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function detectMimeType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

function decodeDataUrl(value, rowId) {
  const match = value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i);
  if (!match) {
    throw new Error(`Image row ${rowId} is not a supported base64 JPEG, PNG, or WebP data URL.`);
  }

  const encoded = match[2].replace(/\s/g, '');
  if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    throw new Error(`Image row ${rowId} contains malformed base64 data.`);
  }

  const buffer = Buffer.from(encoded, 'base64');
  if (buffer.toString('base64') !== encoded) {
    throw new Error(`Image row ${rowId} contains malformed base64 data.`);
  }

  const actualMimeType = detectMimeType(buffer);
  if (!actualMimeType || actualMimeType !== match[1].toLowerCase()) {
    throw new Error(`Image row ${rowId} has content that does not match its data URL MIME type.`);
  }
  return buffer;
}

async function downloadObject(path, rowId) {
  const { data, error } = await supabase.storage.from(bucketName).download(path);
  if (error) throw new Error(`Unable to verify Storage object for row ${rowId}: ${error.message}`);
  const buffer = Buffer.from(await data.arrayBuffer());
  if (buffer.length === 0) throw new Error(`Storage object for row ${rowId} is empty.`);
  return buffer;
}

async function convertToWebp(sourceBuffer, rowId) {
  if (sourceBuffer.length === 0 || sourceBuffer.length > maxBytes) {
    throw new Error(`Image row ${rowId} must be larger than 0 bytes and no more than 5 MB.`);
  }
  if (!detectMimeType(sourceBuffer)) {
    throw new Error(`Image row ${rowId} is not a valid JPEG, PNG, or WebP image.`);
  }

  const converted = await sharp(sourceBuffer, {
    failOn: 'error',
    limitInputPixels: 40_000_000,
  })
    .rotate()
    .resize({ width: 3000, height: 3000, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  let finalImage = converted;
  if (finalImage.data.length > maxBytes) {
    finalImage = await sharp(sourceBuffer, {
      failOn: 'error',
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 68, effort: 5 })
      .toBuffer({ resolveWithObject: true });
  }
  if (finalImage.data.length > maxBytes) {
    throw new Error(`Converted WebP for image row ${rowId} exceeds the 5 MB storage limit.`);
  }

  const blurBuffer = await sharp(finalImage.data)
    .resize({ width: 20, height: 20, fit: 'inside', withoutEnlargement: true })
    .blur(1.5)
    .webp({ quality: 32, effort: 3 })
    .toBuffer();

  return { image: finalImage, blurBuffer };
}

function getStoragePathFromPublicUrl(value) {
  try {
    const url = new URL(value);
    const marker = `/storage/v1/object/public/${bucketName}/`;
    const markerIndex = url.pathname.indexOf(marker);
    if (markerIndex === -1) return null;
    return decodeURIComponent(url.pathname.slice(markerIndex + marker.length));
  } catch {
    return null;
  }
}

function getPrimaryIds(images) {
  const primaryIds = new Set();
  const productsWithPrimary = new Set();

  for (const image of images) {
    if (image.is_primary === true && !productsWithPrimary.has(image.product_id)) {
      primaryIds.add(image.id);
      productsWithPrimary.add(image.product_id);
    }
  }
  for (const image of images) {
    if (!productsWithPrimary.has(image.product_id)) {
      primaryIds.add(image.id);
      productsWithPrimary.add(image.product_id);
    }
  }
  return primaryIds;
}

async function verifySavedImage(rowId, imagePath, blurUrl, expectedWidth, expectedHeight) {
  const storedImage = await downloadObject(imagePath, rowId);
  const storedBlurPath = getStoragePathFromPublicUrl(blurUrl);
  if (!storedBlurPath) throw new Error(`Blur placeholder URL for row ${rowId} is invalid.`);
  const storedBlur = await downloadObject(storedBlurPath, rowId);
  const metadata = await sharp(storedImage).metadata();

  if (
    metadata.format !== 'webp' ||
    metadata.width !== expectedWidth ||
    metadata.height !== expectedHeight ||
    storedBlur.length >= 1024
  ) {
    throw new Error(`Storage verification failed for image row ${rowId}.`);
  }

  const { data: savedRow, error } = await supabase
    .from('product_images')
    .select('id, path, width, height, blur_data_url, url')
    .eq('id', rowId)
    .single();
  if (error) throw new Error(`Unable to verify database row ${rowId}: ${error.message}`);
  if (
    savedRow.path !== imagePath ||
    savedRow.width !== expectedWidth ||
    savedRow.height !== expectedHeight ||
    savedRow.blur_data_url !== blurUrl ||
    savedRow.url.startsWith('data:')
  ) {
    throw new Error(`Database verification failed for image row ${rowId}.`);
  }
}

async function migrateImage(image, primaryIds) {
  const rowId = String(image.id);
  const productId = String(image.product_id);
  const sourceBuffer = image.path
    ? await downloadObject(String(image.path), rowId)
    : decodeDataUrl(String(image.url ?? ''), rowId);
  const { image: converted, blurBuffer } = await convertToWebp(sourceBuffer, rowId);
  const imagePath = `products/${productId}/${rowId}.webp`;
  const blurPath = `products/${productId}/${deriveUuid(`${rowId}:blur`)}.webp`;
  const imageUrl = supabase.storage.from(bucketName).getPublicUrl(imagePath).data.publicUrl;
  const blurUrl = supabase.storage.from(bucketName).getPublicUrl(blurPath).data.publicUrl;

  if (Buffer.byteLength(blurUrl, 'utf8') >= 1024) {
    throw new Error(`Blur placeholder URL for row ${rowId} exceeds the 1 KB limit.`);
  }

  if (!applyChanges) {
    console.log(
      `DRY RUN row=${rowId} source=${sourceBuffer.length}B webp=${converted.data.length}B ` +
      `dimensions=${converted.info.width}x${converted.info.height} primary=${primaryIds.has(rowId)}`
    );
    return;
  }

  const { error: imageUploadError } = await supabase.storage
    .from(bucketName)
    .upload(imagePath, converted.data, {
      cacheControl,
      contentType: 'image/webp',
      upsert: true,
    });
  if (imageUploadError) throw new Error(`Image upload failed for row ${rowId}: ${imageUploadError.message}`);

  const { error: blurUploadError } = await supabase.storage
    .from(bucketName)
    .upload(blurPath, blurBuffer, {
      cacheControl,
      contentType: 'image/webp',
      upsert: true,
    });
  if (blurUploadError) throw new Error(`Blur upload failed for row ${rowId}: ${blurUploadError.message}`);

  const { error: updateError } = await supabase
    .from('product_images')
    .update({
      path: imagePath,
      url: imageUrl,
      width: converted.info.width,
      height: converted.info.height,
      blur_data_url: blurUrl,
      is_primary: primaryIds.has(rowId),
    })
    .eq('id', rowId);
  if (updateError) throw new Error(`Database update failed for row ${rowId}: ${updateError.message}`);

  await verifySavedImage(
    rowId,
    imagePath,
    blurUrl,
    converted.info.width,
    converted.info.height
  );
  console.log(
    `MIGRATED row=${rowId} webp=${converted.data.length}B ` +
    `dimensions=${converted.info.width}x${converted.info.height} primary=${primaryIds.has(rowId)}`
  );
}

async function migrateOrderImageSnapshot(item) {
  const rowId = String(item.id);
  const productId = String(item.product_id ?? '');
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(productId)) {
    throw new Error(`Order item ${rowId} has no valid product ID for its image snapshot.`);
  }

  const sourceBuffer = decodeDataUrl(String(item.product_image ?? ''), rowId);
  const { image: converted } = await convertToWebp(sourceBuffer, rowId);
  const imagePath = `products/${productId}/${deriveUuid(`${rowId}:order-image`)}.webp`;
  const imageUrl = supabase.storage.from(bucketName).getPublicUrl(imagePath).data.publicUrl;

  if (!applyChanges) {
    console.log(
      `DRY RUN order_item=${rowId} source=${sourceBuffer.length}B webp=${converted.data.length}B ` +
      `dimensions=${converted.info.width}x${converted.info.height}`
    );
    return;
  }

  const { error: uploadError } = await supabase.storage
    .from(bucketName)
    .upload(imagePath, converted.data, {
      cacheControl,
      contentType: 'image/webp',
      upsert: true,
    });
  if (uploadError) {
    throw new Error(`Order image upload failed for item ${rowId}: ${uploadError.message}`);
  }

  const { error: updateError } = await supabase
    .from('order_items')
    .update({ product_image: imageUrl })
    .eq('id', rowId);
  if (updateError) {
    throw new Error(`Order image database update failed for item ${rowId}: ${updateError.message}`);
  }

  const storedImage = await downloadObject(imagePath, rowId);
  const metadata = await sharp(storedImage).metadata();
  const { data: savedItem, error: verifyError } = await supabase
    .from('order_items')
    .select('product_image')
    .eq('id', rowId)
    .single();
  if (verifyError) {
    throw new Error(`Unable to verify order image for item ${rowId}: ${verifyError.message}`);
  }
  if (
    metadata.format !== 'webp' ||
    metadata.width !== converted.info.width ||
    metadata.height !== converted.info.height ||
    savedItem.product_image !== imageUrl ||
    savedItem.product_image.startsWith('data:')
  ) {
    throw new Error(`Order image verification failed for item ${rowId}.`);
  }

  console.log(`MIGRATED order_item=${rowId} webp=${converted.data.length}B`);
}

async function main() {
  const { data, error } = await supabase
    .from('product_images')
    .select('id, product_id, url, path, position, is_primary')
    .order('product_id', { ascending: true })
    .order('position', { ascending: true });

  if (error) throw new Error(`Unable to read product images: ${error.message}`);
  const images = data ?? [];
  const primaryIds = getPrimaryIds(images);
  console.log(`${applyChanges ? 'APPLY' : 'DRY RUN'}: ${images.length} product image row(s).`);

  let failures = 0;
  for (const image of images) {
    try {
      await migrateImage(image, primaryIds);
    } catch (error) {
      failures += 1;
      console.error(`FAILED row=${String(image.id)}: ${error instanceof Error ? error.message : 'Unexpected error'}`);
    }
  }

  const { data: orderItems, error: orderItemsError } = await supabase
    .from('order_items')
    .select('id, product_id, product_image')
    .ilike('product_image', 'data:%');
  if (orderItemsError) {
    throw new Error(`Unable to read order image snapshots: ${orderItemsError.message}`);
  }

  const legacyOrderImages = orderItems ?? [];
  console.log(`Found ${legacyOrderImages.length} base64 order image snapshot(s).`);
  for (const item of legacyOrderImages) {
    try {
      await migrateOrderImageSnapshot(item);
    } catch (error) {
      failures += 1;
      console.error(
        `FAILED order_item=${String(item.id)}: ${error instanceof Error ? error.message : 'Unexpected error'}`
      );
    }
  }

  if (applyChanges) {
    const { data: remainingProductImages, error: productImageCheckError } = await supabase
      .from('product_images')
      .select('id')
      .ilike('url', 'data:%');
    if (productImageCheckError) {
      throw new Error(`Unable to verify legacy product image URLs: ${productImageCheckError.message}`);
    }
    const { data: remainingOrderImages, error: orderImageCheckError } = await supabase
      .from('order_items')
      .select('id')
      .ilike('product_image', 'data:%');
    if (orderImageCheckError) {
      throw new Error(`Unable to verify legacy order image URLs: ${orderImageCheckError.message}`);
    }
    if ((remainingProductImages?.length ?? 0) > 0 || (remainingOrderImages?.length ?? 0) > 0) {
      failures += remainingProductImages?.length ?? 0;
      failures += remainingOrderImages?.length ?? 0;
      console.error(
        `Remaining base64 URLs: product_images=${remainingProductImages?.length ?? 0}, ` +
        `order_items=${remainingOrderImages?.length ?? 0}.`
      );
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} image row(s) failed. Correct the reported rows and rerun; the script is idempotent.`);
  }

  console.log(`${applyChanges ? 'Migration' : 'Dry run'} completed successfully.`);
  if (!applyChanges) console.log('No changes were made. Rerun with --apply to upload and update rows.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Migration failed.');
  process.exitCode = 1;
});
