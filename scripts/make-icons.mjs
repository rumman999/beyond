// Renders assets/brand/icon.svg into the PNG sizes the PWA and iOS need.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const src = 'assets/brand/icon.svg';
mkdirSync('public/icons', { recursive: true });
const out = [
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
  ['public/icons/apple-touch-icon.png', 180],
  ['assets/favicon.png', 48],
  ['assets/icon.png', 1024],
];
for (const [file, size] of out) {
  await sharp(src, { density: 384 }).resize(size, size).png().toFile(file);
  console.log('wrote', file);
}
