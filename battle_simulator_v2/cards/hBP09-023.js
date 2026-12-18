/**
 * ベスティア・ゼータ (hBP09-023) Buzzホロメン・白・1st (HP: 220)
 * ギフト「ゴシックゼータ」:
 *   このホロメンが相手のホロメンをダウンさせた時、自分の推しホロメンが〈ベスティア・ゼータ〉なら、
 *   サイコロを2回振る。出た目の合計数がお互いのライフの合計数と同じなら、相手のライフ-1。
 * アーツ「漆黒の諜報」(白白無 120+):
 *   [センターポジション限定]このターンに自分の推しスキル「Good Luck, holoh3ro!」を使っていたなら、
 *   このアーツ+80。
 */
export default {
  number: 'hBP09-023',

  triggers: {
    onOshiSkillUsed(ctx) {
      const info = ctx.oshiSkillInfo;
      if (!info || info.sp) return;
      if ((info.text || '').includes('Good Luck, holoh3ro!')) {
        ctx.addTurnModifier({
          kind: 'hbp09_023_goodLuckUsed',
          ownerIdx: ctx.playerIdx,
          description: 'このターン、推しスキル「Good Luck, holoh3ro!」使用済み',
        });
      }
    },

    *onOpponentDown(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, 'ベスティア・ゼータ')) return;
      yield* ctx.rollDiceFlow({
        count: 2,
        perSum(c, sum) {
          const totalLife = c.player.life.length + c.opponent.life.length;
          c.log(`ゴシックゼータ: サイコロ合計=${sum} / お互いのライフ合計=${totalLife}`);
          if (sum === totalLife) c.reduceOpponentLife(1);
        },
      });
    },
  },

  arts: {
    '漆黒の諜報': {
      dmgBonus(ctx) {
        if (!ctx.inSourceZone('center')) return 0;
        const used = ctx.state.modifiers.some(
          (m) => m.kind === 'hbp09_023_goodLuckUsed' && m.ownerIdx === ctx.playerIdx,
        );
        return used ? 80 : 0;
      },
    },
  },

  ai: {
    roleTags: ['finisher'],
    synergyWith: { names: ['ベスティア・ゼータ'], tags: ['ID3期生'] },
  },
};
