/**
 * ネリッサ・レイヴンクロフト (hBP09-076) ホロメン・紫・2nd (HP: 200)
 * ブルームエフェクト「魔人の臥所」:
 *   自分のホロパワー1～3枚をアーカイブできる：
 *   アーカイブしたホロパワー1枚につき、このターンの間、自分のステージの#歌を持つホロメン全員のアーツ+30。
 * アーツ「妖艶なる音色」(紫紫無 140):
 *   このアーツで相手のホロメンをダウンさせた時、自分のアーカイブの
 *   〈ネリッサ・レイヴンクロフト〉1枚を手札に戻す。
 */
export default {
  number: 'hBP09-076',

  bloomEffect: {
    name: '魔人の臥所',
    *run(ctx) {
      if (ctx.player.holoPower.length === 0) return;
      const max = Math.min(3, ctx.player.holoPower.length);
      const choices = [{ id: 'skip', label: 'アーカイブしない', value: 0 }];
      for (let i = 1; i <= max; i++) {
        choices.push({ id: `hp_${i}`, label: `${i}枚アーカイブ（#歌全員+${i * 30}）`, value: i });
      }
      const n = yield {
        kind: 'chooseMode',
        player: ctx.playerIdx,
        title: 'アーカイブするホロパワーの枚数を選択',
        buildOptions: () => choices,
      };
      if (!n || n <= 0) return;
      const paid = yield* ctx.archiveHoloPowerTop(n);
      if (paid.length <= 0) return;
      const bonus = paid.length * 30;
      yield* ctx.addTurnBuff({
        target: { tag: '歌' },
        select: 'all',
        kind: 'artsPlus',
        amount: bonus,
        description: `魔人の臥所（#歌全員アーツ+${bonus}）`,
      });
    },
  },

  arts: {
    '妖艶なる音色': {
      *onDownDealt(ctx) {
        yield* ctx.recoverArchiveToHand({
          match: { name: 'ネリッサ・レイヴンクロフト' },
          count: 1,
          optional: false,
          title: 'アーカイブから手札に戻す〈ネリッサ・レイヴンクロフト〉を選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['finisher', 'recycle'],
    synergyWith: { names: ['ネリッサ・レイヴンクロフト'], tags: ['Advent', '歌'] },
    bloomValue: ({ player }) => (player.holoPower.length > 0 ? 26 : 0),
  },
};
