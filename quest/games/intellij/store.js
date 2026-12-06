const fs = require('node:fs');
const path = require('node:path');

function createPlayerStore(filePath = path.join(__dirname, 'data', 'players.json')) {
  let data = { players: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && parsed.players && typeof parsed.players === 'object') data = parsed;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  function persist() {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const temporaryPath = `${filePath}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    fs.renameSync(temporaryPath, filePath);
  }

  return {
    saveProfile({ id, nickname, avatar }) {
      const previous = data.players[id] || { unlockedIslands: [], completedIslands: [] };
      const profile = {
        ...previous,
        id,
        nickname,
        avatar,
        unlockedIslands: Array.isArray(previous.unlockedIslands) ? previous.unlockedIslands : [],
        completedIslands: Array.isArray(previous.completedIslands) ? previous.completedIslands : [],
        updatedAt: new Date().toISOString(),
      };
      data.players[id] = profile;
      persist();
      return { ...profile };
    },

    unlockIslandForPlayers(playerIds, island = 'intellij') {
      for (const id of playerIds) {
        const profile = data.players[id];
        if (!profile) continue;
        if (!profile.unlockedIslands.includes(island)) profile.unlockedIslands.push(island);
        if (!profile.completedIslands.includes(island)) profile.completedIslands.push(island);
        profile.updatedAt = new Date().toISOString();
      }
      persist();
      return playerIds.map((id) => ({ ...data.players[id] }));
    },

    getProfile(id) {
      const profile = data.players[id];
      return profile ? { ...profile } : null;
    },

    get data() {
      return data;
    },
  };
}

module.exports = { createPlayerStore };