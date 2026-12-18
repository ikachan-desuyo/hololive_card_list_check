/**
 * ちょこのなすユッケ (hBP08-093) サポート・イベント
 * [T1] 条件: 自ステージ全員が〈癒月ちょこ〉＆ライフ3以下
 * 効果: 自Debut/1st全員アーツ+20、自2nd全員アーツ+60
 */
const ONCE_KEY = 'support:hBP08-093';

export default {
  number: 'hBP08-093',
  ai: {
    supportValue({ engine, player }) {
      if (player.life.length > 3) return 0;
      const idx = engine.state.players.indexOf(player);
      if (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === ONCE_KEY && m.ownerIdx === idx)) return 0;
      const stage = engine._stageHolomems(player);
      return stage.length > 0 && stage.every((h) => engine._nameIs(h.stack[0], '癒月ちょこ')) ? 14 : 0;
    },
  },
  support: {
    canUse(ctx) {
      if (ctx.player.life.length > 3 || ctx.oncePerTurnUsed(ONCE_KEY)) return false;
      const stage = ctx.holomems('self');
      return stage.length > 0 && stage.every((e) => ctx.nameIs(e.top, '癒月ちょこ'));
    },
    *run(ctx) {
      ctx.markOncePerTurn(ONCE_KEY);
      yield* ctx.buffHolomems({
        target: { level: ['Debut', '1st'] }, kind: 'artsPlus', amount: 20,
        description: 'このターンの間、自分のDebut/1stホロメン全員のアーツ+20',
      });
      yield* ctx.buffHolomems({
        target: { level: '2nd' }, kind: 'artsPlus', amount: 60,
        description: 'このターンの間、自分の2ndホロメン全員のアーツ+60',
      });
    },
  },
};
