// Copies the pdf.js data files (fonts, character maps, wasm decoders, ICC profile) into
// public/pdfjs/ so the PDF viewer works fully offline. Runs before `dev` and `build`.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');

if (!existsSync(src)) {
  console.error('pdfjs-dist is not installed. Run "npm install" first.');
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
  cpSync(join(src, dir), join(dest, dir), {
    recursive: true,
    // The JavaScript sandbox (quickjs) is only used for PDF scripting, which we keep disabled.
    filter: (file) => !/quickjs/i.test(file),
  });
}
console.log('pdf.js assets copied to public/pdfjs/');
