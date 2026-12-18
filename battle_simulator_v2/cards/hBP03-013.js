/** 姫森ルーナ (hBP03-013) 白・1st */
export default {
  number: 'hBP03-013',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['姫森ルーナ', 'ルーナイト'] } },
  auraArtsPlus(src, holomem, engine) {
    if (engine._zoneOf(src) !== 'collab') return 0;
    if (engine._zoneOf(holomem) !== 'center') return 0;
    if (!engine._nameIs(holomem.stack[0], '姫森ルーナ')) return 0;
    if (!holomem.attachments.some((a) => a.supportType === 'ファン')) return 0;
    return 20;
  },
  arts: {
    'ムーンギャラクシー': {
      *run(ctx) {
        yield* ctx.recoverArchiveToAttach({
          match: { name: 'ルーナイト' },
          target: { name: '姫森ルーナ' },
          optional: true,
          title: '付ける〈ルーナイト〉を選択（任意）',
        });
      },
    },
  },
};
