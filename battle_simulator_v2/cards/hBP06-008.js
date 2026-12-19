/** 夏色まつり (hBP06-008) 推しホロメン */
import { nameIs } from '../core/effects/matchers.js';
import { KnowledgeTracker } from '../core/knowledge.js';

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
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    *run(ctx) {
      const value = yield* ctx.rollDice();
      const life = ctx.player.life.length;
      if (value >= life) {
        const picked = [];
        const p = ctx.player;
        p._deckViewedNeedsShuffle = true;
        try {
          if (p.deck.length > 0) {
            const card = yield ctx.chooseCard({
              cards: ctx.deckCards(() => true),
              title: 'デッキから手札に加えるカードを選択',
              optional: false,
              deckSearch: true,
              displayCards: [...p.deck],
              intent: 'gain',
            });
            if (card) {
              ctx.removeFromDeck(card);
              ctx.flashReveal(card);
              ctx.addToHand(card, { reveal: true });
              picked.push(card);
            }
          }
        } finally {
          ctx.shuffleDeck({ _skipKnowledge: true });
          if (ctx.engine.state?.knowledge) {
            KnowledgeTracker.notifyDeckSearch(ctx.engine.state.knowledge, {
              ownerIdx: ctx.playerIdx,
              picked,
              dest: 'hand',
              reveal: true,
              remainingDeck: p.deck,
              oppHandLength: p.hand.length,
            });
          }
        }
      }
      if (value <= life) ctx.millToHoloPower(1);
    },
  },
};
