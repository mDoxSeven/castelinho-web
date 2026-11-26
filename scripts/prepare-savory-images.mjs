import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';

const source = 'assets/pizza-sources/savories-001.png';
const { width, height } = await sharp(source).metadata();
if (!width || !height || width !== height || width % 2) throw Error('Expected an even square 2×2 source.');
// Only the first three recipes passed visual review. The fourth tile includes corn,
// which is absent from the Alemã recipe, so it must never be published for that flavor.
for (const [index, name] of ['costela-supreme', 'argentina', 'americana'].entries()) {
  await sharp(source).extract({ left: (index % 2) * width / 2, top: Math.floor(index / 2) * height / 2, width: width / 2, height: height / 2 })
    .resize(640, 640).webp({ quality: 86 }).toFile(`public/pizzas/${name}.webp`);
}
const menu = JSON.parse(await readFile('lib/menu.json', 'utf8'));
const images = JSON.parse(await readFile('lib/flavor-images.json', 'utf8'));
await writeFile('assets/pizza-sources/progress.json', JSON.stringify({
  completedBatches: ['desserts-001', 'savories-001'], sources: ['assets/pizza-sources/desserts-001.png', source],
  completed: images.map(({ id, name, src }) => ({ id, name, src })),
  rejected: [{ id: 'salgada-4', source, tile: 3, reason: 'A corn kernel appears in the image, but corn is not in the Alemã recipe.' }],
  pending: menu.flavors.filter(flavor => !images.some(image => image.id === flavor.id)).map(({ id, name, description }) => ({ id, name, description })),
}, null, 2) + '\n');
console.log('Saved 3 approved savory WebP images; checkpoint now contains 7 completed recipes.');
