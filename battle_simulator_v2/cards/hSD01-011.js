/** AZKi (hSD01-011) 緑・2nd・HP190 */
export default {
  number: 'hSD01-011',
  arts: {
    'SorAZ グラビティ': {
      *run(ctx) {
        if (ctx.findHolomems('self', { name: 'ときのそら' }).length === 0) return;
        if (ctx.player.cheerDeck.length === 0) return;
        const target = yield ctx.chooseHolomem({ side: 'self', title: 'エールデッキの上から1枚を送るホロメンを選択' });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
    'デスティニーソング': {
      *run(ctx) {
        const ok = yield ctx.confirm('アーツ「デスティニーソング」: サイコロを1回振りますか？');
        if (!ok) return;
        const roll = yield* ctx.rollDice();
        if (roll % 2 === 1) {
          ctx.addArtBonus(50, '奇数');
          if (roll === 1) ctx.addArtBonus(50, '1');
        }
      },
    },
  },
};
