/**
 * さくらみこ (hBP07-043) 赤・2nd・HP210
 * コラボエフェクト「holoRêve -みこ-」: 3か5を選び、このターンのダイス目を選んだ数として扱う
 * アーツ「桜は花に顕る」(70+): 〈35P〉1枚につき+70＆1ドロー
 */
export default {
  number: 'hBP07-043',
  ai: { collabValue: () => 50 },
  collabEffect: {
    name: 'holoRêve -みこ-',
    *run(ctx) {
      const value = (yield ctx.confirm('サイコロの目をいくつとして扱いますか？（はい=5 / いいえ=3）', '5', '3')) ? 5 : 3;
      ctx.addTurnModifier({
        kind: 'diceFixed', value, ownerIdx: ctx.playerIdx,
        match: (rollerCard) => !!rollerCard && ctx.nameIs(rollerCard, 'さくらみこ'),
        description: `holoRêve -みこ-（〈さくらみこ〉のサイコロの目を${value}として扱う）`,
      });
    },
  },
  arts: {
    '桜は花に顕る': {
      *run(ctx) {
        const count = (ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, '35P')).length;
        if (count <= 0) return;
        ctx.addArtBonus(70 * count, `〈35P〉${count}枚`);
        ctx.draw(count);
      },
    },
  },
};
