/** 熱千めら 2nd（hBP10-071 / 2026-12-11 エラッタ・Q815 20枚ちょうど戻し） */
export default {
  number: 'hBP10-071',
  triggers: {
    *onDown(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', name: '熱千めら' },
        count: 1,
        optional: true,
      });
    },
  },
  arts: {
    'わしは負けんのじゃー！': {
      *run(ctx) {
        const matchGift = { kind: 'holomen', hasGift: true };
        if (ctx.countCards('archive', matchGift) < 20) return;
        const ok = yield ctx.confirm(
          'アーカイブのギフトを持つホロメン20枚をデッキに戻してシャッフルしますか？（相手のライフ-1）',
          '戻す',
          '戻さない',
        );
        if (!ok) return;
        const ret = yield* ctx.returnCardsToDeck({
          from: 'archive',
          match: matchGift,
          min: 20,
          max: 20,
          dest: 'shuffle',
          order: false,
          optional: false,
          title: 'デッキに戻すギフト持ちホロメンを選択（ちょうど20枚）',
        });
        if (ret.length === 20) ctx.reduceOpponentLife(1);
      },
    },
  },
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['熱千めら'], tags: ['アソビ★まわり隊！'] } },
};
