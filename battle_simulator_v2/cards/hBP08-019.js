/**
 * ラオーラ・パンテーラ (hBP08-019) 白・Debut・HP120
 * ギフト「ボナペティート -楽しい食事-」: 〈Chattino〉非装着ならアーツ白-1／装着ならHP+30
 * アーツ「この幸せをシェアしよう」(10): 〈Chattino〉非装着ならデッキから〈Chattino〉1枚を自身に付ける
 */
import { nameIs } from '../core/effects/matchers.js';

const hasChattino = (h, engine) => (h.attachments || []).some((a) => nameIs(engine, a, 'Chattino'));

export default {
  number: 'hBP08-019',
  artsCostReduceAura: (src, target, engine) =>
    (src === target && !hasChattino(src, engine) ? [{ color: '白', amount: 1 }] : []),
  auraHpPlus: (src, target, engine) =>
    (src === target && hasChattino(src, engine) ? 30 : 0),
  arts: {
    'この幸せをシェアしよう': {
      *run(ctx) {
        if (!ctx.sourceHolomem || hasChattino(ctx.sourceHolomem, ctx.engine)) return;
        yield* ctx.searchDeckToAttach({
          match: { name: 'Chattino' },
          target: { self: true },
          count: 1,
          title: 'デッキから付ける〈Chattino〉を選択',
        });
      },
    },
  },
};
