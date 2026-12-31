import { statSync } from 'node:fs';

const budgets = [
  ['dist/tools/index.html', 80_000],
  ['dist/tools/qr-code/index.html', 120_000],
  ['dist/vi/tools/qr-code/index.html', 150_000],
  ['dist/ta/tools/qr-code/index.html', 200_000],
];

let failed = false;
for (const [file, max] of budgets) {
  let size;
  try {
    size = statSync(file).size;
  } catch {
    console.error(`missing build output: ${file}`);
    failed = true;
    continue;
  }
  if (size > max) {
    console.error(`${file}: ${size} bytes exceeds budget ${max}`);
    failed = true;
  } else {
    console.log(`${file}: ${size} / ${max} bytes`);
  }
}
if (failed) process.exit(1);
