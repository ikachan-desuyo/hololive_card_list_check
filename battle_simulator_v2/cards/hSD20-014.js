/**
 * 百灯キョーコの拡声器 (hSD20-014) サポート・ツール
 *
 * このツールが付いている〈百灯キョーコ〉のアーツ+20。
 * ◆1st以上の〈百灯キョーコ〉に付いていたら能力追加
 *   このホロメンが相手のホロメンをダウンさせた時、自分のアーカイブのエール1枚を
 *   自分の#アソビ★まわり隊！を持つバックホロメンに送れる。
 */
export default {
  number: 'hSD20-014',
  attached: {
    artsPlus(holomem, engine) {
      return engine._nameIs(holomem.stack[0], '百灯キョーコ') ? 20 : 0;
    },
    *onOpponentDown(ctx) {
      const h = ctx.sourceHolomem;
      if (!h || !ctx.nameIs(h.stack[0], '百灯キョーコ')) return;
      if (ctx.findHolomems('self', { self: true, minLevel: '1st' }).length === 0) return;
      if (!ctx.hasCards('archive', { kind: 'cheer' })) return;
      if (ctx.findHolomems('self', { zone: 'back', tag: 'アソビ★まわり隊！' }).length === 0) return;
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer' },
        target: { zone: 'back', tag: 'アソビ★まわり隊！' },
        min: 0,
        max: 1,
        optional: true,
      });
    },
  },
  ai: {
    playValue: 30,
    roleTags: ['ramp'],
    synergyWith: { names: ['百灯キョーコ'], tags: ['アソビ★まわり隊！'] },
  },
};
