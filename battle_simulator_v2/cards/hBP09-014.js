/**
 * 大空スバル (hBP09-014) ホロメン・白・2nd (HP: 200)
 * ギフト「それ、没収っスよ！」[ターンに1回]:
 *   相手のターンで、このホロメンが1回に200以上のアーツダメージを受けた時、
 *   相手は、自身のセンターホロメンのエールすべてを好きな順でエールデッキの下に戻す。
 * アーツ「沈まない太陽」(白白白 160+):
 *   前の相手のターンに、ダウンしていた自分のホロメン1人につき、このアーツ+40。
 */
import { EffectContext } from '../core/effects/context.js';
import { KnowledgeTracker } from '../core/knowledge.js';

export default {
  number: 'hBP09-014',

  triggers: {
    *onArtsDamageReceived(ctx, meta) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if ((meta?.dmg || 0) < 200) return;
      const key = `hBP09-014:${ctx.sourceHolomem?.uid || ''}`;
      yield* ctx.withOncePerTurn(key, function* () {
        const opp = ctx.opponent;
        if (!opp.center || opp.center.cheers.length === 0) return;
        const cheers = opp.center.cheers.splice(0);
        let ordered = cheers;
        if (cheers.length > 1) {
          const oppCtx = new EffectContext(ctx.engine, 1 - ctx.playerIdx, { sourceCard: ctx.sourceCard });
          ordered = yield* oppCtx.orderCardsFlow(cheers, 'エールデッキの下に戻す順番');
        }
        opp.cheerDeck.push(...ordered);
        ctx.log(`${opp.name}: センターのエール${ordered.length}枚をエールデッキの下に戻した`);
        if (ctx.state.knowledge) {
          KnowledgeTracker.notifyCheerToCheerDeckBottom(ctx.state.knowledge, {
            ownerIdx: 1 - ctx.playerIdx,
            cards: ordered,
          });
        }
      });
    },
  },

  arts: {
    '沈まない太陽': {
      dmgBonus(ctx) {
        return (ctx.player.downedCardsLastOppTurn || []).length * 40;
      },
    },
  },

  ai: {
    roleTags: ['wall', 'disrupt', 'finisher'],
    synergyWith: { names: ['大空スバル'], tags: ['2期生'] },
  },
};
