import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

for (const directory of ['src/node', 'test', 'scripts']) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    const filename = path.join(directory, entry.name);
    const result = spawnSync(process.execPath, ['--check', filename], { stdio: 'inherit', windowsHide: true });
    if (result.status !== 0) process.exit(result.status || 1);
  }
}
console.log('Backend JavaScript syntax checks passed.');
