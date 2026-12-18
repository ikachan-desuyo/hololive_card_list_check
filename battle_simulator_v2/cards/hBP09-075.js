/**
 * ネリッサ・レイヴンクロフト (hBP09-075) ホロメン・紫・1st (HP: 140)
 * ギフト「魔人のオフモード」:
 *   [センターポジション限定]自分の推しスキルを使った時、このターンの間、
 *   自分のコラボの〈ネリッサ・レイヴンクロフト〉のアーツに必要な紫-1。
 * アーツ「安らぎの歌」(紫 40):
 *   自分の推しホロメンが〈ネリッサ・レイヴンクロフト〉なら、自分のデッキを1枚引き、
 *   自分の手札1枚をホロパワーにする。
 */
import { pushHoloPower } from '../core/zones.js';
import { KnowledgeTracker } from '../core/knowledge.js';

export default {
  number: 'hBP09-075',

  triggers: {
    *onOshiSkillUsed(ctx) {
      if (ctx.oshiSkillInfo?.sp) return;
      if (!ctx.inSourceZone('center')) return;
      const collab = ctx.player.collab;
      if (!collab || !ctx.nameIs(collab.stack[0], 'ネリッサ・レイヴンクロフト')) return;
      yield* ctx.addTurnBuff({
        target: { only: collab },
        select: 'all',
        kind: 'artsCostDelta',
        amount: 0,
        extra: { color: '紫', delta: -1 },
        description: `このターン、${collab.stack[0].name} のアーツに必要な紫-1`,
      });
    },
  },

  arts: {
    '安らぎの歌': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, 'ネリッサ・レイヴンクロフト')) return;
        ctx.draw(1);
        if (ctx.player.hand.length === 0) return;
        const card = yield ctx.chooseCard({
          cards: ctx.player.hand,
          title: 'ホロパワーに置く手札を選択',
          optional: false,
          intent: 'discard',
        });
        if (!card) return;
        ctx.removeFromHand(card);
        pushHoloPower(ctx.player, card);
        ctx.log(`${ctx.player.name}: 手札から1枚をホロパワーに置いた`);
        if (ctx.state.knowledge) {
          KnowledgeTracker.notifyHoloPowerPush(ctx.state.knowledge, {
            ownerIdx: ctx.playerIdx,
            cards: [card],
            from: 'hand',
            reveal: false,
          });
        }
      },
    },
  },

  ai: {
    roleTags: ['draw', 'ramp'],
    synergyWith: { names: ['ネリッサ・レイヴンクロフト'], tags: ['Advent', '歌'] },
  },
};
