/** 一条莉々華 (hBP04-037) 赤・2nd */
export default {
  number: 'hBP04-037',
  ai: { roleTags: ['disrupt', 'removal'], synergyWith: { names: ['限界飯'] } },
  bloomEffect: {
    name: 'KPG',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        count: 1,
        optional: true,
        title: 'サイコロを1回振りますか？（KPG）',
        branches: [{
          test: (v) => v >= 4,
          *run(c) {
            if (c.opponent.collab || c.findHolomems('opp', { zone: 'back' }).length === 0) return;
            const entry = yield c.opponentChoosesHolomem({
              filter: (e) => e.pos.zone === 'back',
              title: 'コラボポジションに移動させるバックホロメンを選ぶ（KPG）',
            });
            if (entry) c.moveToCollabOwner(entry.holomem);
          },
        }],
      });
    },
  },
  arts: {
    'お？　喧嘩する？': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 50, select: 'unique' });
        if (!ctx.usedSupportNamed('限界飯')) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 30,
          title: '特殊ダメージ30を与える相手ホロメンを選択（限界飯）',
        });
      },
    },
  },
};
