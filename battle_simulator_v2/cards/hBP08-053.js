/**
 * 水宮枢 (hBP08-053) 青・2nd・HP160
 * ギフト「しゅぴしゅわ～～っ！！！！」: [センター限定]相手センターのバトン必要無色5+なら相手センターのアーツ必要無色+2
 * アーツ「届け、この愛」(50): 相手センターのバトン必要無色5+なら相手Debut以外に特殊100
 */
import { COLORLESS } from '../core/constants.js';

function batonColorlessOf(engine, holomem) {
  const idx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(holomem));
  if (idx < 0) return 0;
  return engine._effectiveBatonCost(holomem, holomem.stack[0].batonTouch || [], idx)
    .filter((c) => c === COLORLESS).length;
}

export default {
  number: 'hBP08-053',
  oppArtsCostDelta(src, target, engine) {
    if (engine._zoneOf(src) !== 'center' || engine._zoneOf(target) !== 'center') return [];
    return batonColorlessOf(engine, target) >= 5 ? [{ color: COLORLESS, amount: -2 }] : [];
  },
  arts: {
    '届け、この愛': {
      *run(ctx) {
        if (!ctx.opponent.center || ctx.batonCostCount(ctx.opponent.center, COLORLESS) < 5) return;
        yield* ctx.dealSpecialDamageTo({
          target: { not: { level: 'Debut' } },
          amount: 100,
          title: '特殊ダメージ100を与える相手ホロメンを選択（Debut以外）',
        });
      },
    },
  },
};
