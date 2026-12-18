/**
 * 熱千めら (hSD21-003) Debut・紫・#アソビ★まわり隊！
 * コラボエフェクト「炎を鎮める不思議な力」:
 *   自分が後攻で最初のターンなら、自分のデッキから、ギフトを持つ〈熱千めら〉2枚を公開する。
 *   その中から1枚を手札に加え、残ったカードをアーカイブする。そしてデッキをシャッフルする。
 */
import { matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hSD21-003',
  collabEffect: {
    name: '炎を鎮める不思議な力',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      const pool = [];
      ctx.player._deckViewedNeedsShuffle = true;
      try {
        for (let i = 0; i < 2; i++) {
          const cand = ctx.deckCards((c) => matchCard(ctx, c, { kind: 'holomen', hasGift: true, name: '熱千めら' }));
          const card = yield ctx.chooseCard({
            cards: cand,
            title: `公開するギフトを持つ〈熱千めら〉を選択（${i + 1}/2）`,
            optional: true,
            skipLabel: '見つからなかったことにする',
            deckSearch: true,
            displayCards: [...ctx.player.deck],
          });
          if (!card) break;
          ctx.removeFromDeck(card);
          ctx.flashReveal(card);
          ctx.player.revealed.push(card);
          pool.push(card);
        }
        if (pool.length > 0) {
          const toHand = pool.length === 1
            ? pool[0]
            : yield ctx.chooseCard({
              cards: [...pool],
              title: '手札に加える〈熱千めら〉を選択（残りはアーカイブ）',
              optional: false,
            });
          if (toHand) {
            pool.splice(pool.indexOf(toHand), 1);
            ctx.addToHand(toHand, { reveal: true });
          }
          for (const rest of pool) {
            ctx._unreveal(rest);
            ctx.player.archive.push(rest);
            ctx.recordDeckArchive(1);
            ctx.log(`${ctx.player.name}: ${rest.name} をアーカイブした`);
          }
          pool.length = 0;
        }
      } finally {
        for (const leftover of pool) {
          ctx._unreveal(leftover);
          ctx.player.deck.push(leftover);
        }
        ctx.shuffleDeck();
      }
    },
  },
  ai: {
    roleTags: ['search', 'comboPiece'],
    synergyWith: { names: ['熱千めら'] },
  },
};
