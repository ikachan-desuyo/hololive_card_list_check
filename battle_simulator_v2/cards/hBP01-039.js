/** 兎田ぺこら (hBP01-039) 緑・Debut */
export default {
  number: 'hBP01-039',
  ai: { roleTags: ['ramp'], collabValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '兎田ぺこら') && player.cheerDeck.length > 0 ? 18 : 0), },
  collabEffect: {
    name: 'ギャラクシーアイドル',
    *run(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '兎田ぺこら')) return;
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？（偶数でエールデッキの上から1枚を自分のホロメンに送る）',
        branches: [{
          test: (v) => {
            ctx.markOncePerTurn('兎田ぺこら:diceRolled');
            return v % 2 === 0;
          },
          *run(c) {
            if (c.player.cheerDeck.length === 0) return;
            // Q65/Q76 準拠: エールの色を確認してから送るホロメンを選ぶ
            const [cheer] = c.lookTopCheerDeck(1);
            if (!cheer) return;
            c.flashReveal(cheer);
            c.log(`${c.player.name}: エールデッキから ${cheer.name} を公開`);
            const target = yield c.chooseHolomem({
              side: 'self',
              title: `公開した ${cheer.name} を送る自分のホロメンを選択`,
            });
            if (target) c.sendRevealedCheer(cheer, target.holomem);
            else c.cheerDeckToBottom([cheer]);
          },
        }],
      });
    },
  },
};
