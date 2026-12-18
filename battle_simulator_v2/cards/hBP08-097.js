/**
 * りっちしょこらのハンバーグ (hBP08-097) サポート・イベント（#食べ物）
 * [T1] 自1人HP20回復→アーカイブ#食べ物イベント2+ならアーカイブのエール1枚をそのホロメンへ
 */
const FOOD_EVENT = { supportType: 'イベント', tag: '食べ物' };
const ONCE_KEY = 'hBP08-097_りっちしょこらのハンバーグ';

export default {
  number: 'hBP08-097',
  ai: { supportValue: () => 20 },
  support: {
    canUse: (ctx) => {
      if (ctx.oncePerTurnUsed(ONCE_KEY) || ctx.holomems('self').length === 0) return false;
      const canHeal = ctx.holomems('self').some((e) => (e.holomem.damage || 0) > 0);
      const canCheer = ctx.countCards('archive', FOOD_EVENT) >= 2 && ctx.hasCards('archive', { kind: 'cheer' });
      return canHeal || canCheer;
    },
    *run(ctx) {
      ctx.markOncePerTurn(ONCE_KEY);
      const target = yield ctx.chooseHolomem({ side: 'self', title: 'HP20回復するホロメンを選択' });
      if (!target) return;
      ctx.heal(target.holomem, 20);
      if (ctx.countCards('archive', FOOD_EVENT) < 2) return;
      yield* ctx.sendCheerFromArchive({
        target: { only: target.holomem }, count: 1,
        title: `${target.top.name} に送るエールをアーカイブから選択`,
      });
    },
  },
};
