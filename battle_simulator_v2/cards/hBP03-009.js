/** 姫森ルーナ (hBP03-009) 白・Debut */
export default {
  number: 'hBP03-009',
  ai: { roleTags: ['search'], synergyWith: { names: ['ルーナイト'] } },
  arts: {
    'みんな～、おりゅ～？': {
      *run(ctx) {
        if (ctx.holomems('self', { hasAttachment: { name: 'ルーナイト' } }).length > 0) return;
        yield* ctx.searchDeckToAttach({
          match: { name: 'ルーナイト' },
          triggerAttach: true,
          title: '公開して付ける〈ルーナイト〉を選択（任意）',
        });
      },
    },
  },
};
