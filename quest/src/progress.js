export const KEY = 'jetbrains.quest.progress.v1';
const islands = ['pycharm', 'webstorm', 'intellij'];
let memory;

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.version !== 1 || typeof saved.passportId !== 'string' ||
        !/^[\w-]{8,100}$/.test(saved.passportId) || !Array.isArray(saved.completedIslands)) return;
    const completedIslands = islands.filter((id) => saved.completedIslands.includes(id));
    if (!completedIslands.includes('pycharm')) completedIslands.length = 0;
    if (!completedIslands.includes('webstorm')) {
      const finalIsland = completedIslands.indexOf('intellij');
      if (finalIsland >= 0) completedIslands.splice(finalIsland, 1);
    }
    const results = Object.fromEntries(completedIslands.filter((id) =>
      saved.results?.[id]?.completed === true).map((id) => [id, saved.results[id]]));
    return { ...saved, airIntroCompleted: true, completedIslands, results };
  } catch {
    return undefined;
  }
}

function save(progress) {
  memory = progress;
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // The active quest still works while this page stays open.
  }
  return progress;
}

export function loadProgress(preferStored = false) {
  const saved = read();
  if (saved && (preferStored || !memory || memory.passportId !== saved.passportId ||
      saved.completedIslands.length >= memory.completedIslands.length)) memory = saved;
  if (memory) return memory;
  const now = new Date().toISOString();
  const passportId = Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
  return save({ version: 1, passportId, airIntroCompleted: true, completedIslands: [],
    results: {}, createdAt: now, updatedAt: now });
}

export function resetProgress() {
  const progress = loadProgress();
  try {
    localStorage.removeItem(KEY);
  } catch {
    // The current tab can still reset its in-memory progress.
  }
  return save({ ...progress, airIntroCompleted: true, completedIslands: [], results: {},
    updatedAt: new Date().toISOString() });
}

export function getIslandState(id, progress) {
  if (id === 'air') return 'BOOTH';
  if (id === 'future') return 'COMING_SOON';
  if (!islands.includes(id)) return undefined;
  if (progress.completedIslands.includes(id)) return 'COMPLETED';
  if (id === 'pycharm') return 'AVAILABLE';
  const previous = islands[islands.indexOf(id) - 1];
  return progress.completedIslands.includes(previous) ? 'AVAILABLE' : 'LOCKED';
}

export function getCompletedCount(progress) {
  return Number(progress.airIntroCompleted) + progress.completedIslands.length;
}

export function completeIsland(id, result) {
  const progress = loadProgress();
  if (getIslandState(id, progress) !== 'AVAILABLE') return progress;
  if (progress.results[id]?.completed) return progress;
  const now = new Date().toISOString();
  return save({ ...progress, completedIslands: [...progress.completedIslands, id],
    results: { ...progress.results, [id]: { ...result, completed: true, completedAt: now } },
    updatedAt: now });
}
