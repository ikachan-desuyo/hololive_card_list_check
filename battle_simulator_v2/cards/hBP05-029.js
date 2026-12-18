/** 儒烏風亭らでん (hBP05-029) 緑・1st・Buzz */
export default {
  number: 'hBP05-029',
  ai: { roleTags: ['search', 'finisher'], synergyWith: { names: ['儒烏風亭らでん'], tags: ['きのこ', 'ReGLOSS'] } },
  arts: {
    '誰かの為に生きてきたけど': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '儒烏風亭らでん')) return;
        yield* ctx.searchDeckToHand({
          match: { supportType: 'イベント', tag: 'きのこ' },
          count: 1,
          title: '手札に加える #きのこ のイベントを選択（任意）',
        });
      },
    },
    '漸く自分の人生を生きてる': {
      dmgBonus: (ctx) => ctx.findHolomems('self', { level: '2nd', tag: 'ReGLOSS' }).length > 0 ? 40 : 0,
    },
  },
};
