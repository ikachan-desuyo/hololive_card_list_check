/**
 * カエラ・コヴァルスキア (hBP09-042) Buzzホロメン・赤・1st (HP: 240)
 * ギフト「森の賢者」:
 *   このホロメンが相手のホロメンをダウンさせた時、自分のアーカイブのホロメン1枚を手札に戻す。
 * アーツ「木立にひそむ神秘」(赤赤 70):
 *   自分のアーカイブの#カエラ'sアームズを持つツール1枚をこのホロメンに付ける。
 */
export default {
  number: 'hBP09-042',

  triggers: {
    *onOpponentDown(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen' },
        count: 1,
        optional: false,
        title: 'アーカイブから手札に戻すホロメンを選択',
      });
    },
  },

  arts: {
    '木立にひそむ神秘': {
      *run(ctx) {
        yield* ctx.recoverArchiveToAttach({
          match: { supportType: 'ツール', tag: "カエラ'sアームズ" },
          target: { self: true },
          count: 1,
          optional: false,
          triggerAttach: true,
          title: 'このホロメンに付ける#カエラ\'sアームズのツールを選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['recycle', 'finisher'],
    synergyWith: { names: ['カエラ・コヴァルスキア'], tags: ["カエラ'sアームズ"] },
  },
};
