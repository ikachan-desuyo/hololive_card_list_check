/**
 * ぐるぐるTIME！ (hSD20-013) サポート・イベント・LIMITED
 *
 * このカードは、自分のステージのホロメン全員が#アソビ★まわり隊！を持つホロメンでなければ使えない。
 * 相手のバックホロメン1人を選ぶ。選んだホロメンと相手のセンターホロメンを交代させる。
 * その後、相手と勝敗が決まるまでじゃんけんする。自分が勝ったなら、自分のデッキを3枚引く。
 */
import { isFrontlineMoveBlocked } from '../core/zones.js';

export default {
  number: 'hSD20-013',
  support: {
    canUse(ctx) {
      const all = ctx.holomems('self');
      if (all.length === 0 || !all.every((e) => ctx.hasTag(e.top, 'アソビ★まわり隊！'))) return false;
      const opp = ctx.opponent;
      const canSwap = !!opp.center && opp.back.length > 0 && !isFrontlineMoveBlocked(ctx.state, opp.center, 1 - ctx.playerIdx);
      return canSwap || ctx.player.deck.length > 0;
    },
    *run(ctx) {
      const opp = ctx.opponent;
      if (opp.center && opp.back.length > 0 && !isFrontlineMoveBlocked(ctx.state, opp.center, 1 - ctx.playerIdx)) {
        const picked = opp.back.length === 1
          ? { holomem: opp.back[0] }
          : yield ctx.chooseHolomem({
            side: 'opp',
            filter: { zone: 'back' },
            title: '相手のセンターと交代させる相手のバックホロメンを選択',
          });
        if (picked) {
          yield* ctx.swapStage('opp', { zone: 'center' }, { only: picked.holomem });
        }
      }
      const res = yield* ctx.playJanken({ title: 'ぐるぐるTIME！ じゃんけん' });
      if (res === 'win') ctx.draw(3);
    },
  },
  ai: {
    playValue: ({ engine, idx, player, opp }) => {
      const canAttack = [player.center, player.collab].some((h) => h && !h.rested && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
      const canSwap = !!(opp?.center && opp?.back?.length > 0);
      if (canSwap && canAttack) return 48;
      return player.deck.length >= 3 ? 25 : -10;
    },
    roleTags: ['disrupt', 'draw'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
  },
};
