/** 雪花ラミィ (hBP04-046) 青・1st */
export default {
  number: 'hBP04-046',
  ai: { roleTags: ['removal'] },
  arts: {
    'いっぱい頑張るよ！': {
      *run(ctx) {
        if (ctx.findHolomems('self', { hasAttachment: { supportType: 'ファン' } }).length === 0) return;
        yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 10 });
      },
    },
  },
};
