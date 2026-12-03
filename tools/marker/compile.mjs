import { writeFileSync } from 'node:fs';
import { loadImage } from 'canvas';
import { OfflineCompiler } from 'mind-ar/src/image-target/offline-compiler.js';

const image = await loadImage(process.argv[2] ?? '/work/rack-marker.png');
const compiler = new OfflineCompiler();
let last = -10;
await compiler.compileImageTargets([image], (p) => {
  if (p - last >= 10) { console.log(`progreso ${p.toFixed(0)}%`); last = p; }
});
const data = compiler.exportData();
writeFileSync(process.argv[3] ?? '/work/rack-marker.mind', Buffer.from(data));
console.log('listo:', data.byteLength, 'bytes');
