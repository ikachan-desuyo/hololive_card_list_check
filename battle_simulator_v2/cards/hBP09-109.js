/**
 * メイクアップ (hBP09-109) サポート・ツール
 * このツールが付いている〈綺々羅々ヴィヴィ〉のアーツ+20。
 * ◆1st以上の〈綺々羅々ヴィヴィ〉に付いていたら能力追加:
 *   [センターポジション限定]自分のパフォーマンスステップが終了する時、
 *   このターンにBloomした#FLOW GLOWを持つホロメン1人を、自分の手札のホロメンを使ってもう1回Bloomできる。
 */
import { matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hBP09-109',

  attached: {
    artsPlus(holomem, engine) {
      return engine._nameIs(holomem.stack?.[0], '綺々羅々ヴィヴィ') ? 20 : 0;
    },

    *onPerformanceStepEnd(ctx) {
      if (ctx.playerIdx !== ctx.state.turnPlayer) return;
      const host = ctx.sourceHolomem;
      if (!host || !ctx.inSourceZone('center')) return;
      const top = host.stack?.[0];
      if (!top || !ctx.nameIs(top, '綺々羅々ヴィヴィ')) return;
      if (!matchCard(ctx, top, { minLevel: '1st' }, { holomem: host })) return;

      const eligible = ctx.findHolomems('self', {
        bloomedThisTurn: true,
        allTags: ['FLOW', 'GLOW'],
      }).filter((e) => ctx.player.hand.some((c) => ctx.canReBloom(e.holomem, c)));
      if (eligible.length === 0) return;

      const chosen = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => eligible.some((x) => x.holomem === e.holomem),
        optional: true,
        title: 'もう1回Bloomする#FLOW GLOWを持つホロメンを選択（任意）',
      });
      if (!chosen) return;
      yield* ctx.reBloom(chosen.holomem, { optional: false });
    },
  },

  ai: {
    roleTags: ['finisher', 'comboPiece'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
    confirmValue: 3,
  },
};
