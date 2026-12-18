/** 百灯キョーコ 1st（hBP10-044） */
export default {
  number: 'hBP10-044',
  // ギフト: 休憩もそろそろ終わりかな ([センターポジション限定][ターンに1回] アーツ被弾時、#アソビ★まわり隊！バックへエール送付可)
  triggers: {
    *onArtsDamageReceived(ctx) {
      if (!ctx.inSourceZone('center')) return;
      const key = `hBP10-044:gift:${ctx.sourceHolomem?.uid ?? 'x'}`;
      if (ctx.oncePerTurnUsed(key)) return;
      if (ctx.player.cheerDeck.length === 0) return;
      const backs = ctx.findHolomems('self', { zone: 'back', tag: 'アソビ★まわり隊！' });
      if (backs.length === 0) return;
      const ok = yield ctx.confirm('エールデッキの上から1枚を#アソビ★まわり隊！のバックホロメンに送りますか？', '送る', '送らない');
      if (!ok) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { zone: 'back', tag: 'アソビ★まわり隊！' },
        title: 'エールを送る#アソビ★まわり隊！バックホロメンを選択',
      });
      if (!entry) return;
      ctx.markOncePerTurn(key);
      ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
    },
  },
  ai: { roleTags: ['ramp'], synergyWith: { names: ['百灯キョーコ'], tags: ['アソビ★まわり隊！'] } },
};
