/**
 * パヴォリア・レイネ (hBP08-030) 緑・Debut・HP130
 * コラボエフェクト「一歩ずつ」: 手札#ID2期生ホロメン1枚アーカイブ可→エールデッキ上1枚を自バックへ
 */
export default {
  number: 'hBP08-030',
  ai: { collabValue: ({ player }) => (player.cheerDeck.length > 0 && (player.back || []).length > 0 && player.hand.some((c) => c.kind === 'holomen' && (c.tags || []).includes('ID2期生')) ? 45 : 0), cheerGain: 1 },
  collabEffect: {
    name: '一歩ずつ',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'back' }).length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'hand', match: { kind: 'holomen', tag: 'ID2期生' }, count: 1, optional: true,
        title: '手札の#ID2期生ホロメン1枚をアーカイブして、エールデッキの上から1枚をバックホロメンに送りますか？',
      });
      if (!paid.paid) return;
      const dest = yield ctx.chooseHolomem({
        side: 'self', filter: (e) => e.pos.zone === 'back',
        title: 'エールを送るバックホロメンを選択',
      });
      if (dest) ctx.sendCheerFromCheerDeckTop(dest.holomem);
    },
  },
};
