import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const copies = [
  {
    src: path.join(ROOT, 'node_modules', 'three', 'build', 'three.module.min.js'),
    dest: path.join(ROOT, 'public', 'vendor', 'three', 'three.module.min.js')
  },
  {
    src: path.join(ROOT, 'node_modules', 'three', 'build', 'three.core.min.js'),
    dest: path.join(ROOT, 'public', 'vendor', 'three', 'three.core.min.js')
  },
  {
    src: path.join(ROOT, 'node_modules', 'peerjs', 'dist', 'peerjs.min.js'),
    dest: path.join(ROOT, 'public', 'vendor', 'peerjs', 'peerjs.min.js')
  }
];

for (const { src, dest } of copies) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`Copied ${path.relative(ROOT, src)} -> ${path.relative(ROOT, dest)}`);
}
