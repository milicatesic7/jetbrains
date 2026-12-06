import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const defaultStorePath = path.join(directory, '..', 'data', 'profiles.json');

export function createProfileStore(storePath = defaultStorePath) {
  const parent = path.dirname(storePath);
  fs.mkdirSync(parent, { recursive: true });

  let store = { profiles: {} };
  if (fs.existsSync(storePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      if (parsed && parsed.profiles && typeof parsed.profiles === 'object') store = parsed;
    } catch (error) {
      throw new Error(`Could not read profile store at ${storePath}: ${error.message}`);
    }
  }

  function write() {
    const temporaryPath = `${storePath}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
    fs.renameSync(temporaryPath, storePath);
  }

  return {
    unlockWebstorm(profileId, playerName) {
      const existing = store.profiles[profileId] ?? {};
      const unlockedIslands = new Set(existing.unlockedIslands ?? []);
      const completedIslands = new Set(existing.completedIslands ?? []);
      unlockedIslands.add('webstorm');
      completedIslands.add('webstorm');
      store.profiles[profileId] = {
        ...existing,
        playerName,
        unlockedIslands: [...unlockedIslands],
        completedIslands: [...completedIslands],
        updatedAt: new Date().toISOString(),
      };
      write();
    },
  };
}