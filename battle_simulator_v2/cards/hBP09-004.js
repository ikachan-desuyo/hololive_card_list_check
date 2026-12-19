/**
 * カエラ・コヴァルスキア (hBP09-004) 推しホロメン・赤 (LIFE: 5)
 * 推しステージスキル「TO THE FORGE NOW」[ターンに1回]:
 *   自分の#カエラ'sアームズを持つツールを、〈カエラ・コヴァルスキア〉に付けた時、自分のデッキを2枚引く。
 * 推しスキル「レアアイテムを発見せよ！」[ホロパワー：-2][ターンに1回]:
 *   自分のステージの#カエラ'sアームズを持つツール2枚をアーカイブする。
 *   この能力で2枚アーカイブしたなら、相手のDebut以外の[センターホロメンかコラボホロメン]に、特殊ダメージ100を与える。
 */
export default {
  number: 'hBP09-004',

  oshiStageSkill: {
    *onAttached(ctx, { host, card }) {
      if (!host || !card) return;
      if (card.supportType !== 'ツール' || !ctx.hasTag(card, "カエラ'sアームズ")) return;
      if (!ctx.nameIs(host.stack[0], 'カエラ・コヴァルスキア')) return;
      yield* ctx.withOncePerTurn('hBP09-004:oshiStage', () => {
        ctx.draw(2);
      });
    },
  },

  oshiSkill: {
    name: 'レアアイテムを発見せよ！',
    canUse: () => true,
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      const opp = engine.state.players[1 - idx];
      const arms = engine._stageHolomems(p).reduce((s, h) => s + (h.attachments || []).filter((a) => a.supportType === 'ツール' && (a.tags || []).includes("カエラ'sアームズ")).length, 0);
      return arms < 2 || ![opp.center, opp.collab].some((h) => h && !engine._hasBloomLevel(h, 'Debut'));
    },
    *run(ctx) {
      const armsCount = ctx.holomems('self').reduce((s, e) => s + (e.holomem.attachments || []).filter(
        (a) => a.supportType === 'ツール' && ctx.hasTag(a, "カエラ'sアームズ"),
      ).length, 0);
      const take = Math.min(2, armsCount);
      if (take <= 0) return;
      const paid = yield* ctx.payCost({
        type: 'attachment',
        match: { supportType: 'ツール', tag: "カエラ'sアームズ" },
        min: take,
        max: take,
        title: 'アーカイブする#カエラ\'sアームズのツールを選択',
      });
      if (paid.count === 2) {
        yield* ctx.dealSpecialDamageTo({
          side: 'opp',
          target: { zone: ['center', 'collab'], excludeLevel: 'Debut' },
          amount: 100,
          title: '特殊ダメージ100を与える相手のDebut以外の前衛を選択',
        });
      }
    },
  },

  ai: {
    roleTags: ['draw', 'removal', 'finisher'],
    synergyWith: { names: ['カエラ・コヴァルスキア'], tags: ["カエラ'sアームズ"] },
    confirmValue: 3,
  },
};
