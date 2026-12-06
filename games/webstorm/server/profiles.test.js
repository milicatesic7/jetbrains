import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { tmpdir } from 'node:os';
import { createProfileStore } from './profiles.js';

test('persists WebStorm completion for every profile while preserving existing islands', () => {
  const testDirectory = fs.mkdtempSync(path.join(tmpdir(), 'webstorm-profiles-test-'));
  const storePath = path.join(testDirectory, 'profiles.json');
  fs.writeFileSync(storePath, JSON.stringify({
    profiles: {
      'profile-one': { unlockedIslands: ['starter'], completedIslands: ['starter'] },
    },
  }));

  try {
    const store = createProfileStore(storePath);
    store.unlockWebstorm('profile-one', 'Architect');
    store.unlockWebstorm('profile-two', 'Engineer');
    store.unlockWebstorm('profile-one', 'Architect');

    const persisted = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    assert.deepEqual(persisted.profiles['profile-one'].unlockedIslands, ['starter', 'webstorm']);
    assert.deepEqual(persisted.profiles['profile-one'].completedIslands, ['starter', 'webstorm']);
    assert.deepEqual(persisted.profiles['profile-two'].unlockedIslands, ['webstorm']);
    assert.deepEqual(persisted.profiles['profile-two'].completedIslands, ['webstorm']);
  } finally {
    fs.rmSync(testDirectory, { recursive: true, force: true });
  }
});