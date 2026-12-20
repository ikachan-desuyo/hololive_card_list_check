/**
 * 宙科そぴあ (hSD20-011) 2nd・青・#アソビ★まわり隊！
 * コラボエフェクト「（自称）天才宇宙飛行士」:
 *   自分のアーカイブのエール2枚を自分の#アソビ★まわり隊！を持つホロメン1人に送れる。
 * アーツ「『ひらめき』担当」80+:
 *   このホロメンのエール1～3枚をアーカイブできる:アーカイブしたエール1枚につき、このアーツ+20。
 */
export default {
  number: 'hSD20-011',
  collabEffect: {
    name: '（自称）天才宇宙飛行士',
    *run(ctx) {
      if (!ctx.hasCards('archive', { kind: 'cheer' })) return;
      if (ctx.findHolomems('self', { tag: 'アソビ★まわり隊！' }).length === 0) return;
      const ok = yield ctx.confirm('アーカイブのエール2枚（1枚のみなら1枚）を#アソビ★まわり隊！を持つホロメン1人に送りますか？');
      if (!ok) return;
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer' },
        target: { tag: 'アソビ★まわり隊！' },
        min: 2,
        max: 2,
        singleTarget: true,
        optional: false,
      });
    },
  },
  arts: {
    '「ひらめき」担当': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          min: 1,
          max: 3,
          optional: true,
          title: 'このホロメンのエール1～3枚をアーカイブして+20/枚しますか？',
        });
        if (paid.paid && paid.count > 0) {
          ctx.addArtBonus(paid.count * 20, '「ひらめき」担当');
        }
      },
    },
  },
  ai: {
    roleTags: ['ramp', 'finisher'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
    collabValue: ({ engine, player }) => (player.archive.some((c) => c.kind === 'cheer') && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('アソビ★まわり隊！')) ? 34 : 0),
  },
};
