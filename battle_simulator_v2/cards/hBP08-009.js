/**
 * IRyS (hBP08-009) 白・Debut・HP110
 * コラボエフェクト「分かり合える日が来るかもね」: ホロパワーからサポート1枚手札→シャッフル→加えたならデッキ上1枚をホロパワーへ
 */
export default {
  number: 'hBP08-009',
  ai: { collabValue: ({ player }) => (player.holoPower.length > 0 ? 55 : 0) },
  collabEffect: {
    name: '分かり合える日が来るかもね',
    *run(ctx) {
      if (ctx.player.holoPower.length === 0) return;
      const picked = yield* ctx.lookHoloPowerAndPick({
        match: { kind: 'support' }, min: 0, max: 1,
        title: 'ホロパワーから手札に加えるサポートカードを選択（任意）',
        skipLabel: '加えない',
      });
      if (picked.length > 0) ctx.millToHoloPower(1);
    },
  },
};
