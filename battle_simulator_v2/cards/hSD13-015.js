/** ラオーラ・パンテーラ (hSD13-015) 無色・Spot・HP160 */
export default {
  number: 'hSD13-015',
  collabEffect: {
    name: '正義の諧調',
    *run(ctx) {
      const ret = yield* ctx.returnCheerToCheerDeckBottom({ from: 'stage', count: 1, optional: true });
      if (ret.length === 0) return;
      yield* ctx.searchCheerDeckAndSend({ count: 1, optional: false, title: 'エールデッキから送るエールを選択' });
    },
  },
  arts: {
    'コーヒーをどうぞ！': {
      dmgBonus(ctx) {
        const colors = new Set();
        for (const e of ctx.findHolomems('self', { zone: ['center', 'collab'], tag: 'Justice' })) {
          for (const cheer of e.holomem.cheers) {
            for (const c of ctx.cheerEffectiveColors(e.holomem, cheer)) {
              if (c && c !== '無色') colors.add(c);
            }
          }
        }
        return colors.size >= 2 ? 20 : 0;
      },
    },
  },
};
