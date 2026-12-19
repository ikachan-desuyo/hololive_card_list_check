/** ロボ子さん (hBP06-066) 紫・2nd */
import { KnowledgeTracker } from '../core/knowledge.js';

export default {
  number: 'hBP06-066',
  ai: { roleTags: ['removal', 'comboPiece'], synergyWith: { names: ['ろぼさー'], tags: ['0期生'] } },
  triggers: {
    *onAllyArtsUse(ctx) {
      const user = ctx.attackInfo?.sourceHolomem;
      if (!ctx.inSourceZone('center') || !user || ctx.engine._zoneOf(user) !== 'collab') return;
      if (!(user.stack[0].tags || []).includes('0期生')) return;
      const picked = [];
      const p = ctx.player;
      p._deckViewedNeedsShuffle = true;
      try {
        if (p.deck.length > 0) {
          const card = yield ctx.chooseCard({
            cards: ctx.deckCards(() => true),
            title: 'デッキから公開してアーカイブするカードを選択',
            optional: false,
            deckSearch: true,
            displayCards: [...p.deck],
            intent: 'discard',
          });
          if (card) {
            ctx.removeFromDeck(card);
            ctx.flashReveal(card);
            p.archive.push(card);
            ctx.recordDeckArchive(1);
            ctx.log(`${p.name}: ${card.name} をデッキからアーカイブ`);
            picked.push(card);
          }
        }
      } finally {
        ctx.shuffleDeck({ _skipKnowledge: true });
        if (ctx.engine.state?.knowledge) {
          KnowledgeTracker.notifyDeckSearch(ctx.engine.state.knowledge, {
            ownerIdx: ctx.playerIdx,
            picked,
            dest: 'archive',
            reveal: true,
            remainingDeck: p.deck,
          });
        }
      }
    },
  },
  arts: {
    '＜封印＞ ダークブライダル': {
      *run(ctx) {
        if ((ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, 'ろぼさー')).length < 3) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 70,
          title: '特殊ダメージ70を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
