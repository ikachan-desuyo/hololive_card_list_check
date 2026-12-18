/**
 * 天音かなた (hBP01-001) 推しホロメン・白
 *
 * 推しスキル「ぎゅっぎゅっ」[ホロパワー：-3][ターンに1回]:
 *   相手のセンターホロメンの残りHPを50にする。
 *   → oshiSkill（能動）。残りHP = effectiveHp - damage。これを 50 にするので
 *     damage = effectiveHp - 50（0未満にはしない）。テキストどおり「50にする」ので、
 *     残りHPが50以下のセンターには damage を増やさない（HPは下げるだけの効果ではあるが、
 *     「50にする」=設定であるため、現状以下にする処理のみ行い回復はしない）。
 *     ※コスト[ホロパワー：-3]はエンジン側が処理するため run には書かない。
 *
 * SP推しスキル「握りつぶしちゃうぞ」[ホロパワー：-2][ゲームに1回]:
 *   このターンの間、自分のホロメン1人のアーツ+50。そのホロメンの色が白の時、さらに、そのアーツ+50。
 *   → spOshiSkill（能動）。選んだホロメンに artsPlus のターン修正を付与。
 *     白（engine._hasColor: 多色・全色扱い対応）なら合計+100。
 */
export default {
  number: 'hBP01-001',
  oshiSkill: {
    name: 'ぎゅっぎゅっ',
    aiSkip(engine, ownerIdx) {
      const opp = engine.state.players[1 - ownerIdx];
      if (!opp.center) return true;
      return engine.effectiveHp(opp.center) - opp.center.damage <= 50;
    },
    *run(ctx) {
      const opp = ctx.opponent;
      if (!opp.center) return;
      const center = opp.center;
      const hp = ctx.engine.effectiveHp(center);
      // Q19/Q20: 残りHPが40以下でも50にする（HP指定のため「回復」ではない＝onHealed不発）
      const newDamage = Math.max(0, hp - 50);
      if (newDamage !== center.damage) {
        // Q327/Q382/Q536: 「HPは相手の能力で減らず、変動しない」(hBP03-065/hBP04-024/hBP06-097) により50への変更も防がれる
        const immKind = newDamage > center.damage ? 'hpSetDecrease' : 'hpSet';
        const imm = ctx.engine.effects.damageImmuneInfo(center, 'center', immKind, null);
        if (imm.immune) {
          ctx.log(`${center.stack[0].name} のHPは変動しない（${imm.reason}）`);
          return;
        }
        center.damage = newDamage;
        ctx.log(`${center.stack[0].name} の残りHPを50にした（累計${center.damage}/${hp}）`);
      }
    },
  },
  spOshiSkill: {
    name: '握りつぶしちゃうぞ',
    aiSkip(engine, ownerIdx) {
      return engine._stageHolomems(engine.state.players[ownerIdx]).length === 0;
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        title: 'このターン アーツ+50（白ならさらに+50）するホロメンを選択',
      });
      if (!entry) return;
      const chosen = entry.holomem;
      // 「色が白の時」: 多色（白緑等）・「すべての色を持つ」扱いも白を持つ (2.4.3)
      const isWhite = ctx.engine._hasColor(chosen, '白');
      const amount = isWhite ? 100 : 50;
      ctx.addTurnModifier({
        kind: 'artsPlus', amount, ownerIdx: ctx.playerIdx,
        match: (h) => h === chosen,
        description: `このターンの間、${chosen.stack[0].name} のアーツ+${amount}`,
      });
    },
  },
};
