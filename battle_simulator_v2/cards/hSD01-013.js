/** SorAZ (hSD01-013) 白緑・1st・HP130（〈ときのそら〉〈AZKi〉別名） */
export default {
  number: 'hSD01-013',
  arts: {
    '越えたい未来': {
      *run(ctx) {
        const ok = yield ctx.confirm('サイコロを1回振りますか？');
        if (!ok) return;
        const v = yield* ctx.rollDice();
        if (v % 2 === 1) ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem);
        else ctx.draw(1);
      },
    },
  },
};
