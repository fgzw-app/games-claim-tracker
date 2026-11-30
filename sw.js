const CACHE_NAME = 'game-tracker-data';
const SEEN_IDS_KEY = '/last-seen-ids.json';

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
    'redeem your key', 'activate a product on steam', 'arp level', 'tier 2', 'tier 3', 'tier 4',
    'newsletter', 'subscribe', 'sign up', 'sign-up', 'register',
    'create an account', 'create your account', 'survey', 'promo code',
    'coupon', 'redeem', 'discord'
  ];

  for (const keyword of externalKeySites) {
    if (fullText.includes(keyword)) return false;
  }

  return true;
}

// Strict filter to discard DLCs, expansions, and item packs while keeping 100%-off base games
function isBaseGame(game) {
  const type = (game.type || '').toLowerCase().trim();
  if (type && type !== 'game') return false;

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

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data && event.notification.data.url;
  if (!targetUrl) return;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

async function checkGamesAndNotify() {
  try {
    const timestamp = Date.now();
    const [steamRes, epicRes] = await Promise.allSettled([
      fetch(`https://www.gamerpower.com/api/giveaways?platform=steam&type=game&t=${timestamp}`),
      fetch(`https://www.gamerpower.com/api/giveaways?platform=epic-games-store&type=game&t=${timestamp}`)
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
    combined.forEach((game) => {
      if (game && game.id != null && isSteamOrEpic(game.platforms) && isBaseGame(game) && isDirectStorefront(game)) {
        uniqueMap.set(String(game.id), game);
      }
    });

    const steamAndEpicGames = Array.from(uniqueMap.values());
    if (steamAndEpicGames.length === 0) return;

    const cache = await caches.open(CACHE_NAME);
    const storedRes = await cache.match(SEEN_IDS_KEY);
    let knownIds = [];
    if (storedRes) {
      try {
        const parsed = await storedRes.json();
        if (Array.isArray(parsed)) knownIds = parsed.map(String);
      } catch {
        knownIds = [];
      }
    }

    const currentIds = steamAndEpicGames.map((g) => String(g.id));
    const newDrops = steamAndEpicGames.filter((g) => !knownIds.includes(String(g.id)));

    // Avoid spamming on first-ever baseline run; alert on subsequent new drops
    if (knownIds.length > 0 && newDrops.length > 0) {
      for (const game of newDrops.slice(0, 5)) {
        const isEpic = (game.platforms || '').toLowerCase().includes('epic');
        const platLabel = isEpic ? 'Epic Games' : 'Steam';
        await self.registration.showNotification(`Free on ${platLabel}: ${game.title || 'New Game'}`, {
          body: game.worth ? `${game.worth} -> FREE` : 'Limited-time 100% off game',
          icon: 'icon-192-v2.png',
          badge: 'icon-192-v2.png',
          tag: `game-${game.id}`,
          data: { url: game.open_giveaway_url || '' }
        });
      }
    }

    await cache.put(SEEN_IDS_KEY, new Response(JSON.stringify(currentIds), {
      headers: { 'Content-Type': 'application/json' }
    }));
  } catch (err) {
    console.warn('Background sync error:', err);
  }
}
