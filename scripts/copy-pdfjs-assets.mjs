// Copies the pdf.js data files (fonts, character maps, wasm decoders, ICC profile) into
// public/pdfjs/ so the PDF viewer works fully offline. Runs before `dev` and `build`;
// skips the copy when the files for the installed pdf.js version are already there.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');
const marker = join(dest, '.version');

if (!existsSync(src)) {
  console.error('pdfjs-dist is not installed. Run "npm install" first.');
  process.exit(1);
}

const { version } = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'));
if (existsSync(marker) && readFileSync(marker, 'utf8') === version) process.exit(0);

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
  cpSync(join(src, dir), join(dest, dir), {
    recursive: true,
    // The JavaScript sandbox (quickjs) is only used for PDF scripting, which stays disabled.
    filter: (file) => !/quickjs/i.test(file),
  });
}
writeFileSync(marker, version);
console.log(`pdf.js ${version} assets copied to public/pdfjs/`);
