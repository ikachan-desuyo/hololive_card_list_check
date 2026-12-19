/**
 * パヴォリア・レイネ (hBP08-032) 緑・2nd・HP180
 * ブルームエフェクト「新しい旅へ」: 自2nd[〈クレイジー・オリー〉/〈アーニャ・メルフィッサ〉]1人アーツ+70
 * アーツ「ストラクチュラル・カラー」(80+): 自〈パヴォリア・レイネ〉以外の#ID2期生に紫/黄エール付きがいれば+70
 */
export default {
  number: 'hBP08-032',
  ai: { bloomValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => engine._hasBloomLevel(h, '2nd') && (engine._nameIs(h.stack[0], 'クレイジー・オリー') || engine._nameIs(h.stack[0], 'アーニャ・メルフィッサ'))) ? 55 : 0) },
  bloomEffect: {
    name: '新しい旅へ',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { level: '2nd', name: ['クレイジー・オリー', 'アーニャ・メルフィッサ'] },
        select: 'choose', kind: 'artsPlus', amount: 70,
        title: 'このターン アーツ+70する2ndホロメン（クレイジー・オリー / アーニャ・メルフィッサ）を選択',
      });
    },
  },
  arts: {
    'ストラクチュラル・カラー': {
      dmgBonus: (ctx) =>
        (ctx.findHolomems('self', {
          excludeName: 'パヴォリア・レイネ',
          tag: 'ID2期生',
          hasCheer: { color: ['紫', '黄'] },
        }).length > 0 ? 70 : 0),
    },
  },
};
