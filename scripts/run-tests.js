// Runs each test file in its own node --test process, one after another.
// Works the same on Windows, macOS and Linux (no shell globs).
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const testDir = path.join(root, 'test');
const unitOnly = process.argv.includes('--unit');
const filter = process.argv.slice(2).find((a) => !a.startsWith('--'));

const files = readdirSync(testDir)
  .filter((f) => f.endsWith('.test.js'))
  .filter((f) => !unitOnly || !f.startsWith('e2e-'))
  .filter((f) => !filter || f.includes(filter))
  .sort((a, b) => Number(a.startsWith('e2e-')) - Number(b.startsWith('e2e-')) || a.localeCompare(b));

let failed = 0;
for (const f of files) {
  process.stdout.write(`\n# ${f}\n`);
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', path.join(testDir, f)], { stdio: 'inherit', cwd: root });
  if (r.status !== 0) failed++;
}
process.stdout.write(`\n${files.length - failed}/${files.length} test files passed\n`);
process.exitCode = failed ? 1 : 0;
