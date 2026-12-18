/**
 * 常闇トワ (hBP09-005) 推しホロメン・青 (LIFE: 5)
 * 推しステージスキル「魔弾の射手」[ターンに1回]:
 *   自分のセンターの〈常闇トワ〉は、アーツを使った後、そのホロメンが持つ異なるアーツ名のアーツをもう1回使える。
 * 推しスキル「とびっきりオーバーなショット」[ホロパワー：-2][ターンに1回]:
 *   自分のパフォーマンスステップが終了する時に使える：
 *   このターンに自分の#歌を持つホロメンがアーツを使った回数1回につき、自分のデッキを1枚引く。
 */
export default {
  number: 'hBP09-005',

  oshiStageSkill: {
    reArtsDifferentName(holomem, engine, ownerIdx) {
      return engine.state.players[ownerIdx].center === holomem
        && engine._nameIs(holomem.stack[0], '常闇トワ');
    },

    onArtsUse(ctx) {
      const top = ctx.sourceHolomem?.stack?.[0];
      if (!top || !ctx.hasTag(top, '歌')) return;
      if (ctx.player._hbp09_005_turn !== ctx.state.turn) {
        ctx.player._hbp09_005_turn = ctx.state.turn;
        ctx.player._hbp09_005_songArtsCount = 0;
      }
      ctx.player._hbp09_005_songArtsCount += 1;
    },

    *onPerformanceStepEnd(ctx) {
      if (ctx.playerIdx !== ctx.state.turnPlayer) return;
      const p = ctx.player;
      if (p.usedOshiSkillThisTurn >= ctx.engine._oshiSkillCap(ctx.playerIdx)) return;
      if (p.holoPower.length < 2) return;
      const drawCount = p._hbp09_005_turn === ctx.state.turn ? (p._hbp09_005_songArtsCount || 0) : 0;
      const ok = yield ctx.confirm(
        `推しスキル「とびっきりオーバーなショット」（ホロパワー-2 → ${drawCount}枚ドロー）を使いますか？`,
        '使う',
        '使わない',
      );
      if (!ok) return;
      yield* ctx.archiveHoloPowerTop(2);
      p.usedOshiSkillThisTurn += 1;
      ctx.log(`${p.name}: 推しスキル「とびっきりオーバーなショット」発動（${drawCount}枚ドロー）`);
      if (drawCount > 0) ctx.draw(drawCount);
      const info = { text: 'とびっきりオーバーなショット', sp: false };
      for (const h of ctx.engine._stageHolomems(p)) {
        const trig = ctx.engine.registry.get(h.stack[0].number)?.triggers?.onOshiSkillUsed;
        if (trig) {
          ctx.engine._enqueueTrigger({
            ownerIdx: ctx.playerIdx,
            run: trig,
            label: `${h.stack[0].name}: onOshiSkillUsed`,
            opts: { playerIdx: ctx.playerIdx, sourceCard: h.stack[0], sourceHolomem: h, oshiSkillInfo: info },
          });
        }
      }
    },
  },

  // パフォーマンスステップ終了時の誘発型のため、メインステップでは選択不可
  oshiSkill: {
    name: 'とびっきりオーバーなショット',
    canUse: () => false,
    *run() {},
  },

  ai: {
    roleTags: ['finisher', 'draw'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
    confirmValue: ({ engine, player }) => {
      const n = player?._hbp09_005_turn === engine?.state?.turn ? (player._hbp09_005_songArtsCount || 0) : 0;
      return n >= 2 ? 3 : -1;
    },
  },
};
