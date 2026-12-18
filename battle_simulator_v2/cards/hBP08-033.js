/**
 * パヴォリア・レイネ (hBP08-033) 緑・2nd・HP190
 * コラボエフェクト「監視者の眼差し」: エールデッキからエール1枚を自#IDへ送る→シャッフル
 * アーツ「ノックアウト・ツイスト」(140): アーカイブのエール1〜2枚を自〈パヴォリア・レイネ〉1人へ送る
 */
export default {
  number: 'hBP08-033',
  ai: { collabValue: () => 60, cheerGain: 2 },
  collabEffect: {
    name: '監視者の眼差し',
    *run(ctx) {
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer' },
        target: { tag: 'ID' },
        count: 1,
        title: 'エールデッキから送るエールを選択',
      });
    },
  },
  arts: {
    'ノックアウト・ツイスト': {
      *run(ctx) {
        if (!ctx.hasCards('archive', { kind: 'cheer' })) return;
        const dest = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.nameIs(e.top, 'パヴォリア・レイネ'),
          title: 'アーカイブのエールを送る〈パヴォリア・レイネ〉を選択',
        });
        if (!dest) return;
        yield* ctx.sendCheerFromArchive({
          target: { only: dest.holomem }, min: 1, max: 2, singleTarget: true,
          title: 'アーカイブから送るエールを選択（1～2枚）',
        });
      },
    },
  },
};
