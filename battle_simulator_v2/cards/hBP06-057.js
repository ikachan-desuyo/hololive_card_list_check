/** 森カリオペ (hBP06-057) 青・Debut */
export default {
  number: 'hBP06-057',
  ai: { roleTags: ['draw'] },
  arts: {
    "Mori's Underground Live": {
      *run(ctx) {
        ctx.draw(1);
        if (ctx.player.hand.length > 0) yield* ctx.payCost({ type: 'hand', count: 1, title: 'アーカイブする手札を1枚選択' });
      },
    },
  },
};
