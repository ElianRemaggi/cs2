import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
for (const repo of ['ByMykel/CSGO-API', 'ByMykel/counter-strike-image-tracker', 'somespecialone/cs2-items-schema', 'heapyxyz/items-parser']) {
  const name = repo.split('/').pop();
  if (existsSync(new URL(name + '/.git', root))) continue;
  const result = spawnSync('git', ['clone', '--depth', '1', 'https://github.com/' + repo + '.git'], {
    cwd: fileURLToPath(root), stdio: 'inherit'
  });
  if (result.status !== 0) {
    if (result.error) console.error(result.error.message);
    process.exitCode = 1;
  }
}
