/**
 * ベスティア・ゼータ (hBP07-021) 白・2nd・HP200
 * ブルームエフェクト「任務手伝ってくれる？」: アーカイブの[〈BAZO〉/〈Zecretary〉]1枚を自ホロメンに付ける
 * アーツ「最高のシークレットエージェント」(160+): 自ステージに#ID3期生Buzzがいるなら+40
 */
export default {
  number: 'hBP07-021',
  ai: { bloomValue: ({ engine, player }) => (player.archive.some((c) => c.kind === 'support' && (engine._nameIs(c, 'BAZO') || engine._nameIs(c, 'Zecretary'))) ? 60 : 0) },
  bloomEffect: {
    name: '任務手伝ってくれる？',
    *run(ctx) {
      yield* ctx.recoverArchiveToAttach({
        match: { kind: 'support', name: ['BAZO', 'Zecretary'] },
        count: 1,
        optional: false,
        title: '付ける〈BAZO〉か〈Zecretary〉を選択',
      });
    },
  },
  arts: {
    '最高のシークレットエージェント': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { buzz: true, tag: 'ID3期生' }).length > 0 ? 40 : 0),
    },
  },
};
