function isSteamOrEpic(platformStr) {
  const plat = (platformStr || '').toLowerCase();
  return plat.includes('epic') || plat.includes('steam');
}

// Reject third-party key sites (Alienware, SteelSeries, Razer, Gleam, etc.)
function isDirectStorefront(game) {
  const fullText = `${game.title || ''} ${game.description || ''} ${game.instructions || ''} ${game.open_giveaway_url || ''}`.toLowerCase();
  
  const externalKeySites = [
    'alienware', 'steelseries', 'razer', 'intel gaming', 'gleam.io',
    'fanatical', 'humble bundle', 'humblebundle', 'indiegala',
    'lenovo', 'crucial', 'overwolf', 'mmobomb', 'mmorpg.com',
    'key giveaway', 'steam key', 'limited keys', 'while supplies last',
    'redeem your key', 'activate a product on steam', 'arp level', 'tier 2', 'tier 3', 'tier 4'
  ];

  for (const keyword of externalKeySites) {
    if (fullText.includes(keyword)) return false;
  }

  return true;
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

    if (epicRes.status === 'fulfilled' && epicRes.value.ok) {
      const json = await epicRes.value.json();
      if (Array.isArray(json)) epicData = json;
    }

    const combined = [...steamData, ...epicData];
    const uniqueMap = new Map();
    combined.forEach(game => {
      if (isSteamOrEpic(game.platforms) && isBaseGame(game) && isDirectStorefront(game)) {
        uniqueMap.set(game.id, game);
      }
    });

    const steamAndEpicGames = Array.from(uniqueMap.values());
    if (steamAndEpicGames.length === 0) return;

    // Retrieve cached list of seen game IDs
    const cache = await caches.open('game-tracker-data');
    const storedRes = await cache.match('/last-seen-ids.json');
    let knownIds = [];
    if (storedRes) {
      knownIds = await storedRes.json();
    }

    const currentIds = steamAndEpicGames.map(g => String(g.id));
    const newDrops = steamAndEpicGames.filter(g => !knownIds.includes(String(g.id)));
