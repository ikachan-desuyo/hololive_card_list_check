/**
 * スイカ割り (hEB01-028) サポート・イベント・LIMITED
 *
 * 自分のステージの2ndホロメン1人を選ぶ。このターンの間、選んだホロメンのアーツ+30し、
 * そのホロメンがアーツダメージでホロメンをダウンさせた時、自分のデッキを2枚引く。
 */
import { EffectContext } from '../core/effects/context.js';

export default {
  number: 'hEB01-028',
  support: {
    canUse(ctx) {
      return ctx.findHolomems('self', { level: '2nd' }).length > 0;
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.isBloomLevel(e.holomem, '2nd'),
        title: 'スイカ割りの対象2ndホロメンを選択',
      });
      if (!entry) return;
      const chosen = entry.holomem;
      const ownerIdx = ctx.playerIdx;
      ctx.addTurnModifier({
        kind: 'artsPlus',
        amount: 30,
        ownerIdx,
        targetUids: [chosen.uid],
        match: (h) => h === chosen,
        description: 'スイカ割り: アーツ+30（このターン）',
      });
      ctx.addTurnModifier({
        kind: 'onSourceDown',
        ownerIdx,
        targetUids: [chosen.uid],
        match: (h) => h === chosen,
        onDown(engine, _downed, meta) {
          if (meta && meta.type !== 'art') return;
          new EffectContext(engine, ownerIdx, {}).draw(2);
          engine.log('スイカ割り: ホロメンをダウンさせた → 2枚ドロー');
        },
        description: 'スイカ割り: アーツダメージでダウンさせた時2枚ドロー（このターン）',
      });
    },
  },
  ai: {
    playValue: ({ engine, player }) =>
      engine._stageHolomems(player).some((h) => engine._hasBloomLevel(h, '2nd')) ? 58 : 0,
    roleTags: ['draw', 'finisher'],
  },
};
