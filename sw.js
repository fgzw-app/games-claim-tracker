function isSteamOrEpic(platformStr) {
  const plat = (platformStr || '').toLowerCase();
  return plat.includes('epic') || plat.includes('steam');
}

// Strict filter to discard DLCs, expansions, and item packs while keeping 100%-off base games
function isBaseGame(game) {
  const type = (game.type || '').toLowerCase().trim();
  if (type === 'loot' || type === 'beta') return false;

  const text = `${game.title || ''} ${game.description || ''}`.toLowerCase();
  const rejectWords = [
    ' dlc', '(dlc', '[dlc', 'dlc ',
    'expansion', 'add-on', 'addon', 'season pass',
    'soundtrack', 'artbook', 'starter pack', 'bonus pack',
    'skin pack', 'cosmetic', 'in-game content', 'loot pack',
    'beta access', 'playtest', 'item pack'
  ];

  for (const word of rejectWords) {
    if (text.includes(word)) return false;
  }
  return true;
}

// Listen for periodic background sync from Android
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'check-games-sync') {
    event.waitUntil(checkGamesAndNotify());
  }
});

async function checkGamesAndNotify() {
  try {
    const timestamp = Date.now();
    // Omit &type=game so 100%-off Steam store discounts aren't dropped
    const [steamRes, epicRes] = await Promise.allSettled([
      fetch(`https://www.gamerpower.com/api/giveaways?platform=steam&t=${timestamp}`),
      fetch(`https://www.gamerpower.com/api/giveaways?platform=epic-games-store&t=${timestamp}`)
    ]);

    let steamData = [];
    let epicData = [];

    if (steamRes.status === 'fulfilled' && steamRes.value.ok) {
      const json = await steamRes.value.json();
      if (Array.isArray(json)) steamData = json;
    }

    if (epicRes.status === 'fulfilled' && epicRes.value.
