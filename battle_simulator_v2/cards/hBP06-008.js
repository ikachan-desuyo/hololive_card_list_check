/** 夏色まつり (hBP06-008) 推しホロメン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-008',
  ai: { roleTags: ['search', 'ramp', 'comboPiece'], synergyWith: { names: ['夏色まつり'] } },
  spOshiSkill: {
    name: '絶対勝ちたい！！！！！！！',
    aiSkip: (engine, ownerIdx) => !(engine.state.players[ownerIdx].center
      && nameIs(engine, engine.state.players[ownerIdx].center.stack[0], '夏色まつり')),
    *run(ctx) {
      if (!ctx.player.center || !ctx.nameIs(ctx.player.center.stack[0], '夏色まつり')) return;
      ctx.addTurnModifier({
        kind: 'limitedCapBonus',
        amount: 1,
        ownerIdx: ctx.playerIdx,
        description: 'このターン、使えるLIMITEDサポートは2枚になる',
      });
    },
  },
  oshiSkill: {
    *run(ctx) {
      const value = yield* ctx.rollDice();
      const life = ctx.player.life.length;
      if (value >= life) {
        yield* ctx.searchDeckToHand({ count: 1, title: 'デッキから手札に加えるカードを選択' });
      }
      if (value <= life) ctx.millToHoloPower(1);
    },
  },
};
