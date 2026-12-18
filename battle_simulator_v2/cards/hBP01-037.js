/**
 * アキ・ローゼンタール (hBP01-037) 緑・2nd・HP190（#JP #1期生 #ハーフエルフ #お酒）
 * ブルームエフェクト「ゴシックドール」:
 *   自分のエールデッキの上から1枚を、自分のホロメンに送る。
 *   その後、このホロメンにツールが付いている時、このホロメンのHP40回復。
 * アーツ「秘密の合鍵」(70+):
 *   このホロメンにツールが付いている時、このアーツ+50。
 */
export default {
  number: 'hBP01-037',
  bloomEffect: {
    name: 'ゴシックドール',
    *run(ctx) {
      // Q65/Q68: エールデッキにカードがあれば色を確認してから送るホロメンを選ぶ（空でも回復は続行）
      if (ctx.player.cheerDeck.length > 0 && ctx.holomems('self').length > 0) {
        const [cheer] = ctx.lookTopCheerDeck(1);
        if (cheer) {
          ctx.flashReveal(cheer);
          ctx.log(`${ctx.player.name}: エールデッキから ${cheer.name} を公開`);
          const target = yield ctx.chooseHolomem({
            side: 'self',
            title: `公開した ${cheer.name} を送る自分のホロメンを選択`,
          });
          if (target) ctx.sendRevealedCheer(cheer, target.holomem);
          else ctx.cheerDeckToBottom([cheer]);
        }
      }
      // その後、このホロメン（アキ自身）にツールが付いていればHP40回復
      const self = ctx.sourceHolomem;
      if (self && self.attachments.some((a) => a.supportType === 'ツール')) {
        ctx.heal(self, 40);
      }
    },
  },
  arts: {
    '秘密の合鍵': {
      dmgBonus(ctx) {
        return ctx.sourceHolomem?.attachments.some((a) => a.supportType === 'ツール') ? 50 : 0;
      },
    },
  },
};
