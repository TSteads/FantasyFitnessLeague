import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Fantasy Fitness League', short_name: 'FFL', description: 'Private fitness competitions with friends.',
    start_url: '/home', display: 'standalone', background_color: '#0e1110', theme_color: '#0e1110',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [{ name: 'Check in', url: '/check-in' }, { name: 'League table', url: '/league' }],
  };
}
