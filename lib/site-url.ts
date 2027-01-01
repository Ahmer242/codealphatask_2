export function getSiteUrl(): URL {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!configuredUrl) {
    throw new Error('NEXT_PUBLIC_SITE_URL is required.');
  }

  let siteUrl: URL;
  try {
    siteUrl = new URL(configuredUrl);
  } catch {
    throw new Error('NEXT_PUBLIC_SITE_URL must be a valid absolute URL.');
  }

  if (
    siteUrl.protocol !== 'https:' ||
    siteUrl.username ||
    siteUrl.password ||
    siteUrl.search ||
    siteUrl.hash
  ) {
    throw new Error('NEXT_PUBLIC_SITE_URL must be a clean HTTPS origin.');
  }

  return new URL(siteUrl.origin);
}

export function absoluteSiteUrl(path: string): string {
  const siteUrl = getSiteUrl();
  const relativePath = path.replace(/^\/+/, '');
  const absoluteUrl = new URL(relativePath, siteUrl);

  if (absoluteUrl.origin !== siteUrl.origin || absoluteUrl.protocol !== 'https:') {
    throw new Error('Absolute site URLs must stay on the configured HTTPS origin.');
  }

  return absoluteUrl.toString();
}