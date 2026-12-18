/** カラス (hBP04-103) サポート・マスコット */
export default {
  number: 'hBP04-103',
  ai: { roleTags: ['disrupt'], synergyWith: { names: ['ラプラス・ダークネス'] } },
  attached: { artsPlus: () => 10 },
  activatedAbilities: [{
    name: 'カラスの導き',
    oncePerTurn: true,
    canUse: (ctx) => ctx.nameIs(ctx.sourceHolomem.stack[0], 'ラプラス・ダークネス') && ctx.inSourceZone('collab'),
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        count: 1,
        branches: [{ test: (v) => v % 2 === 1, run: (c) => c.moveToBack(c.sourceHolomem) }],
      });
    },
  }],
};
