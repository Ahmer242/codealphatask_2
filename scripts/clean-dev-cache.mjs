import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, '..');
const cachePath = path.resolve(projectRoot, '.next', 'dev', 'cache', 'turbopack');
const expectedParent = `${path.resolve(projectRoot, '.next', 'dev', 'cache')}${path.sep}`;

if (!cachePath.startsWith(expectedParent)) {
  throw new Error('Refusing to remove a path outside the Turbopack development cache.');
}

for (let attempt = 0; ; attempt += 1) {
  try {
    await rm(cachePath, { recursive: true, force: true, maxRetries: 2, retryDelay: 250 });
    console.log('Removed .next/dev/cache/turbopack.');
    break;
  } catch (error) {
    const retryableCodes = ['EACCES', 'EBUSY', 'ENOTEMPTY', 'EPERM'];
    const isRetryable = error && retryableCodes.includes(error.code);

    if (isRetryable && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
      continue;
    }

    if (isRetryable) {
      console.error(
        'Could not remove the Turbopack cache. Stop the Next.js dev server and close processes holding .sst cache files, then retry.',
      );
    }

    throw error;
  }
}
