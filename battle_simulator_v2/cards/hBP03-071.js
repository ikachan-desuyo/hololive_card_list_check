/** 角巻わため (hBP03-071) 黄・1st */
const JANKEN = ['グー', 'チョキ', 'パー'];

export default {
  number: 'hBP03-071',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['わためいと'] } },
  arts: {
    'つのまきじゃんけん': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        if (!self) return;
        const ok = yield ctx.confirm('相手と勝敗が決まるまでじゃんけんをしますか？（勝った時、このターン赤特攻+30）');
        if (!ok) return;
        let won = false;
        for (let round = 0; round < 30; round++) {
          const myHand = yield {
            kind: 'confirm',
            player: ctx.playerIdx,
            title: `じゃんけん（${round + 1}回目）: 手を選ぶ`,
            buildOptions: () => JANKEN.map((h, i) => ({ id: `me${i}`, label: h, value: i })),
          };
          const oppHand = yield {
            kind: 'confirm',
            player: 1 - ctx.playerIdx,
            title: 'じゃんけん: 手を選ぶ',
            buildOptions: () => JANKEN.map((h, i) => ({ id: `op${i}`, label: h, value: i })),
          };
          ctx.log(`じゃんけん: 自分=${JANKEN[myHand]} / 相手=${JANKEN[oppHand]}`);
          if (myHand === oppHand) { ctx.log('あいこ → もう一度'); continue; }
          won = ((myHand + 1) % 3 === oppHand);
          ctx.log(won ? 'じゃんけんに勝った！' : 'じゃんけんに負けた');
          break;
        }
        if (won) {
          ctx.addTurnModifier({
            kind: 'tokkouPlus',
            color: '赤',
            amount: 30,
            ownerIdx: ctx.playerIdx,
            match: (hm) => hm === self,
            description: 'つのまきじゃんけん勝利: このターン このホロメンは赤特攻+30',
          });
        }
      },
    },
  },
  bloomEffect: {
    name: 'Member sheep おかえり～',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { name: 'わためいと' },
        optional: true,
        title: 'アーカイブから手札に戻す〈わためいと〉を選択（任意）',
      });
    },
  },
};
