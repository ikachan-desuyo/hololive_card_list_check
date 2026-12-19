/** 鈍器でぶっ叩くわよ！ (hBP01-110) サポート・イベント・LIMITED */
export default {
  number: 'hBP01-110',
  ai: {
    roleTags: ['disrupt'],
    synergyWith: { names: ['七詩ムメイ'] },
    supportValue() { return 8; },
  },
  support: {
    canUse(ctx) { return ctx.holomems('opp', (e) => e.holomem.cheers.length > 0).length > 0; },
    *run(ctx) {
      const g = (ctx.player._gameOnce = ctx.player._gameOnce || {});
      const center = ctx.holomems('opp', { zone: 'center' })[0];
      if (ctx.player.oshi && ctx.nameIs(ctx.player.oshi, '七詩ムメイ') && !g['hBP01-110'] && center && center.holomem.cheers.length > 0) {
        const useAlt = yield ctx.confirm('能力変更【ゲームに1回】: 相手のセンターホロメンのエール2枚をアーカイブする？（いいえ＝通常効果）');
        if (useAlt) {
          g['hBP01-110'] = true;
          const picked = yield ctx.chooseCards({
            cards: [...center.holomem.cheers],
            count: 2,
            title: 'アーカイブする相手センターのエールを選択（2枚）',
            intent: 'cheerSource',
            cheerSourcePos: center.holomem.cheers.map(() => center.pos),
            side: 'opp',
          });
          for (const cheer of picked) {
            const idx = center.holomem.cheers.indexOf(cheer);
            if (idx !== -1) {
              center.holomem.cheers.splice(idx, 1);
              ctx.opponent.archive.push(cheer);
              ctx.log(`相手センターの ${cheer.name} をアーカイブ`);
            }
          }
          return;
        }
      }
      const dice = yield* ctx.rollDice();
      if (dice > 3) { ctx.log('サイコロが4以上のため効果なし'); return; }
      const target = yield ctx.chooseHolomem({
        side: 'opp',
        filter: (e) => e.holomem.cheers.length > 0,
        title: 'エールをアーカイブする相手のホロメンを選択',
        intent: 'cheerSource',
      });
      if (!target) return;
      const cheer = yield ctx.chooseCard({
        cards: [...target.holomem.cheers],
        title: 'アーカイブする相手のエールを選択',
        intent: 'cheerSource',
        cheerSourcePos: target.holomem.cheers.map(() => target.pos),
        side: 'opp',
      });
      if (!cheer) return;
      const i = target.holomem.cheers.indexOf(cheer);
      if (i !== -1) {
        target.holomem.cheers.splice(i, 1);
        ctx.opponent.archive.push(cheer);
        ctx.log(`${target.holomem.stack[0].name} の ${cheer.name} をアーカイブ`);
      }
    },
  },
};
