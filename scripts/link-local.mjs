// Points the shared packages at sibling folders, for working on several repositories at once.
// "pnpm install --force" goes back to the released versions.
import { existsSync, rmSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';

for (const name of ['contracts', 'ui']) {
  const source = resolve('..', `warehoused-${name}`), target = resolve('node_modules/@warehoused', name);
  if (!existsSync(resolve(source, 'dist'))) throw new Error(`Build ${source} first: pnpm install && pnpm build`);
  rmSync(target, { recursive: true, force: true });
  symlinkSync(source, target, 'junction');
  console.log(`${target} -> ${source}`);
}
