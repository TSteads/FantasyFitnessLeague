// Renders the PNG app icons from public/icon.svg. Run with `npm run icons` after changing the logo.
import { mkdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';

await mkdir('public/icons', { recursive: true });
const svg = await readFile('public/icon.svg', 'utf8');
const square = svg.replace(' rx="10"', '');
const make = (source, size, name) => sharp(Buffer.from(source), { density: 1200 }).resize(size, size).png().toFile(`public/icons/${name}.png`);
await Promise.all([make(svg, 192, 'icon-192'), make(svg, 512, 'icon-512'), make(square, 512, 'maskable-512'), make(square, 180, 'apple-touch-icon')]);
