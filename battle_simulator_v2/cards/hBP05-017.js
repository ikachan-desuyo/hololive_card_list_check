/** 姫森ルーナ (hBP05-017) 白・1st・Buzz */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP05-017',
  ai: { roleTags: ['recycle', 'ramp'], synergyWith: { names: ['ルーナイト'] } },
  // NOTE: artsCostReduction は artName 未受け渡しのため、コラボ時は自身の必要無色軽減として表現（既存 hBP06-056/083 と同方針）
  artsCostReduceAura(src, target, engine) {
    if (src !== target || engine._zoneOf(src) !== 'collab') return [];
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    const count = (owner?.center?.attachments || []).filter((a) => nameIs(engine, a, 'ルーナイト')).length;
    return count > 0 ? [{ color: '無色', amount: count }] : [];
  },
  arts: {
    'レトロロマン': {
      *run(ctx) {
        yield* ctx.recoverArchiveToAttach({
          match: { name: 'ルーナイト' },
          target: { self: true },
          count: 1,
          optional: true,
          triggerAttach: true,
          title: 'このホロメンに付ける〈ルーナイト〉を選択（任意）',
        });
      },
    },
    'ぱくぱく': {},
  },
};
