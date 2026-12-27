import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

/** Pakete mit eigenem Android-Teil. Sie stecken fest in der APK und kommen nicht per Selbst-Aktualisierung. */
function nativePackages(): string[] {
  const names = readdirSync('node_modules').flatMap((n) =>
    n.startsWith('@') ? readdirSync(`node_modules/${n}`).map((m) => `${n}/${m}`) : [n],
  );
  return names
    .filter((n) => existsSync(`node_modules/${n}/android`))
    .map((n) => `${n}@${read(`node_modules/${n}/package.json`).version}`)
    .sort();
}

/** Eigene native Teile (modules/): jede Änderung darin braucht eine neue APK. */
function ownModules(): Record<string, string> {
  const files = readdirSync('modules', { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  return Object.fromEntries(
    files
      .map((f) => join(f.parentPath, f.name))
      .sort()
      .map((p) => [p, createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 12)]),
  );
}

// spec 31: Schlägt dieser Test fehl, hat sich ein nativer Teil geändert. Dann NICHT nur den Schnappschuss
// erneuern, sondern in app.json "version" erhöhen und eine neue APK bauen. Sonst bekommen installierte
// Apps einen Stand, der nicht zu ihnen passt.
const { version, android, plugins } = read('app.json').expo;
it(`native Teile gehören zur App-Version ${version}`, () => {
  expect({ android, plugins, packages: nativePackages(), modules: ownModules() }).toMatchSnapshot();
});
