import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MIVESSORA — Organic Skincare & Beauty Store',
    short_name: 'MIVESSORA',
    description: 'Browse MIVESSORA skincare and beauty products in Pakistan.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F8FCFF',
    theme_color: '#C6D8E6',
    categories: ['shopping'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
