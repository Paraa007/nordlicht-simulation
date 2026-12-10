import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Liest content/scenario.json als rohes JSON, jedes Mal als frische Kopie.
export function rawScenario(): any {
  const path = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8'));
}
