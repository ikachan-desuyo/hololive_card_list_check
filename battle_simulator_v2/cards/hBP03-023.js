/** 兎田ぺこら (hBP03-023) 緑・1st・Buzz */
const DICE_FLAG = '兎田ぺこら:diceRolled';

export default {
  number: 'hBP03-023',
  ai: { roleTags: ['search'] },
  collabEffect: {
    name: 'あんたたちぃ',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？（偶数: デッキからファン1枚を手札へ）',
        perSum: (c) => c.markOncePerTurn(DICE_FLAG),
        branches: [{
          test: (v) => v % 2 === 0,
          *run(c) {
            yield* c.searchDeckToHand({
              match: { supportType: 'ファン' },
              title: '手札に加えるファンを選択',
            });
          },
        }],
      });
    },
  },
  arts: {
    'カードするぺこ': {
      dmgBonus(ctx) {
        return ctx.oncePerTurnUsed(DICE_FLAG) ? 40 : 0;
      },
    },
  },
};
