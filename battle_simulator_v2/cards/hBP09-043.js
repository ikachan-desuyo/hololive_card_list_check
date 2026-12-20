/**
 * カエラ・コヴァルスキア (hBP09-043) ホロメン・赤・2nd (HP: 200)
 * コラボエフェクト「Happy Summer Days」:
 *   自分のステージに#カエラ'sアームズを持つツールが2枚以上あるなら、
 *   自分のアーカイブのエール1枚を自分のホロメンに送る。
 * アーツ「Vacation on Islands」(赤 60):
 *   相手のコラボホロメンに特殊ダメージ30を与える。
 */
export default {
  number: 'hBP09-043',

  collabEffect: {
    name: 'Happy Summer Days',
    *run(ctx) {
      let arms = 0;
      for (const e of ctx.holomems('self')) {
        for (const a of e.holomem.attachments || []) {
          if (a.supportType === 'ツール' && ctx.hasTag(a, "カエラ'sアームズ")) arms++;
        }
      }
      if (arms < 2) return;
      yield* ctx.sendCheerFromArchive({
        count: 1,
        optional: false,
      });
    },
  },

  arts: {
    'Vacation on Islands': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({
          side: 'opp',
          target: { zone: 'collab' },
          select: 'unique',
          amount: 30,
        });
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'removal'],
    synergyWith: { names: ['カエラ・コヴァルスキア'], tags: ["カエラ'sアームズ"] },
    collabValue: ({ engine, player }) => (engine._stageHolomems(player).reduce((s, h) => s + (h.attachments || []).filter((a) => a.supportType === 'ツール' && (a.tags || []).includes("カエラ'sアームズ")).length, 0) >= 2 && player.archive.some((c) => c.kind === 'cheer') ? 32 : 0),
  },
};
