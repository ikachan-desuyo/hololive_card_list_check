/**
 * 不知火フレア (hBP07-085) 黄・1st・HP170
 * コラボエフェクト「私のとっておき！」: デッキ上3枚→〈不知火フレア〉1枚手札・残りアーカイブ
 * アーツ「元気いっぱいカラフルパフェ」(20+): 推し〈不知火フレア〉なら自〈不知火フレア〉1人のエール1枚につき+20
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

function* runMySpecial(ctx) {
  yield* ctx.lookTopDeckAndPick({
    count: 3, pick: 1, upTo: true,
    match: { name: '不知火フレア' },
    dest: 'hand', rest: 'archive', orderRest: false,
    title: '手札に加える〈不知火フレア〉を選択',
  });
}

export default {
  number: 'hBP07-085',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 55 : 0) },
  collabEffect: {
    name: '私のとっておき！',
    run: runMySpecial,
  },
  triggers: {
    // 効果でコラボポジションに移動した時にも誘発（コラボとしては扱わない移動を含む）
    onMoveToCollab: runMySpecial,
  },
  arts: {
    '元気いっぱいカラフルパフェ': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '不知火フレア')) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.nameIs(e.top, '不知火フレア'),
          title: 'このターン エール1枚につきアーツ+20する〈不知火フレア〉を選択',
        });
        if (!target) return;
        yield* ctx.buffHolomems({
          target: { only: target.holomem },
          kind: 'artsPlus',
          amount: (h) => getEffectiveCheerCount(ctx, h) * 20,
          description: `このターン、${target.top.name} のエール1枚につきアーツ+20`,
        });
      },
    },
  },
};
