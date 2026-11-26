import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Keep the generated original and reproducible coordinates before starting another batch.
const source = 'assets/pizza-sources/desserts-001.png';
const { width, height } = await sharp(source).metadata();
if (!width || !height || width !== height || width % 2) throw Error('Expected an even square 2×2 source.');
await mkdir('public/pizzas', { recursive: true });
const names = ['chocolate', 'romeu-e-julieta', 'banana', 'nutella'];
for (const [index, name] of names.entries()) {
  await sharp(source).extract({ left: (index % 2) * width / 2, top: Math.floor(index / 2) * height / 2, width: width / 2, height: height / 2 })
    .resize(640, 640).webp({ quality: 86 }).toFile(`public/pizzas/${name}.webp`);
}
const menu = JSON.parse(await readFile('lib/menu.json', 'utf8'));
const images = JSON.parse(await readFile('lib/flavor-images.json', 'utf8'));
await writeFile('assets/pizza-sources/progress.json', JSON.stringify({
  completedBatch: 'desserts-001', source, completed: images.map(image => ({ id: image.id, name: image.name, src: image.src })),
  pending: menu.flavors.filter(flavor => !images.some(image => image.id === flavor.id)).map(({ id, name, description }) => ({ id, name, description })),
}, null, 2) + '\n');
console.log('Saved 4 individual WebP images and the next-batch checkpoint.');
