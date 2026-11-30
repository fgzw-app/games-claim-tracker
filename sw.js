const currentIds = steamAndEpicGames.map(g => String(g.id));
    const newDrops = steamAndEpicGames.filter(g => !knownIds.includes(String(g.id)));

    if (newDrops.length > 0 && knownIds.length > 0) {
      for (const game of newDrops.slice(0, 5)) {
        const plat = (game.platforms || '').toLowerCase().includes('epic')
          ? 'Epic Games'
          : 'Steam';
        await self.registration.showNotification(`Free on ${plat}: ${game.title}`, {
          body: game.worth ? `${game.worth} -> FREE` : 'Limited-time 100% off game',
          icon: 'icon-192-v2.png',
          badge: 'icon-192-v2.png',
          tag: `game-${game.id}`,
          data: { url: game.open_giveaway_url }
        });
      }
    }

    await cache.put('/last-seen-ids.json', new Response(JSON.stringify(currentIds)));
