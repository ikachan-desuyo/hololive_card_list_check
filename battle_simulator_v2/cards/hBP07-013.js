/**
 * 角巻わため (hBP07-013) 白・2nd・HP210
 * コラボエフェクト「はばないすでーい！！！」: 自〈角巻わため〉全員+20、センターエール6+なら2ドロー
 * アーツ「センキューオーバーシープ！」(90+): 〈わためいと〉1枚につき+50
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP07-013',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); const c = player.center; const has6 = c && getEffectiveCheerCount(engine._effectContext(i), c) >= 6; return has6 ? 65 : 30; } },
  collabEffect: {
    name: 'はばないすでーい！！！',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { name: '角巻わため' },
        kind: 'artsPlus',
        amount: 20,
        description: 'このターン、〈角巻わため〉全員のアーツ+20',
      });
      if (ctx.player.center && getEffectiveCheerCount(ctx, ctx.player.center) >= 6) {
        ctx.draw(2);
      }
    },
  },
  arts: {
    'センキューオーバーシープ！': {
      dmgBonus: (ctx) => (ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, 'わためいと')).length * 50,
    },
  },
};
