/**
 * 鷹嶺ルイ (hBP08-061) 紫・Debut・HP120
 * コラボエフェクト「秘密結社のおもてなし」: 後攻1T目＆推し〈鷹嶺ルイ〉なら相手ホロパワー上1枚を相手手札へ (LIFO 4.15)
 */
import { popHoloPowerOne } from '../core/zones.js';

export default {
  number: 'hBP08-061',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); const opp = engine.state.players[1 - i]; return (engine.state.firstPlayer != null && i >= 0 && i !== engine.state.firstPlayer && player.turnCount === 1 && player.oshi && engine._nameIs(player.oshi, '鷹嶺ルイ') && opp.holoPower.length > 0) ? 50 : 0; } },
  collabEffect: {
    name: '秘密結社のおもてなし',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond() && !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, '鷹嶺ルイ'),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '鷹嶺ルイ')) return;
      const card = popHoloPowerOne(ctx.opponent);
      if (!card) return;
      ctx.opponent.hand.push(card);
      ctx.log(`${ctx.opponent.name}: ホロパワーの上から1枚を手札に加えた`);
    },
  },
};
