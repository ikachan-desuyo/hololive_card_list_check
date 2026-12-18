/** 獅白ぼたん (hBP03-021) 緑・2nd */
export default {
  number: 'hBP03-021',
  ai: {
    roleTags: ['ramp', 'removal'],
    synergyWith: { names: ['獅白ぼたん'], tags: ['シューター'] },
    confirmValue: ({ engine, idx }) => {
      const opp = engine.state.players[1 - idx];
      return opp.center || opp.collab ? 10 : -5;
    },
  },
  bloomEffect: {
    name: 'なんとかしてくれる獅白ぼたん',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer', color: '緑' },
        target: { zone: 'back', tag: 'シューター' },
        min: 0,
        max: 2,
        eachTarget: true,
        optional: true,
        title: 'バックの#シューターに送る緑エールを選択（任意）',
      });
    },
  },
  arts: {
    '神エイム': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '獅白ぼたん')) return;
        const hasBackCheer = ctx.holomems('self', (e) => e.pos.zone === 'back' && e.holomem.cheers.length > 0).length > 0;
        let paid = { paid: false };
        if (hasBackCheer) {
          paid = yield* ctx.payCost({
            type: 'stageCheer',
            from: { zone: 'back' },
            count: 1,
            optional: true,
            title: 'バックホロメンのエール1枚をアーカイブして相手に特殊ダメージ40を与えますか？',
          });
        } else {
          // Q356: バックにエールが無くても〈SSRB〉等の置換ファンを身代わりにアーカイブ可能
          const reps = (ctx.sourceHolomem?.attachments || []).filter(
            (att) => ctx.engine.registry.get(att.number)?.cheerArchiveReplace,
          );
          if (reps.length > 0) {
            const ok = yield ctx.confirm('バックにエールがないため、かわりに〈SSRB〉をアーカイブして相手に特殊ダメージ40を与えますか？', 'アーカイブする', 'しない');
            if (ok) {
              const rep = reps.length === 1 ? reps[0] : yield ctx.chooseCard({ cards: reps, title: '身代わりにアーカイブするカードを選択' });
              if (rep) {
                const ai = ctx.sourceHolomem.attachments.indexOf(rep);
                if (ai !== -1) {
                  ctx.sourceHolomem.attachments.splice(ai, 1);
                  ctx.player.archive.push(rep);
                  ctx.log(`${ctx.sourceHolomem.stack[0].name}: バックにエールなし → かわりに${rep.name}をアーカイブ`);
                  paid = { paid: true, items: [rep], count: 1 };
                }
              }
            }
          }
        }
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          amount: 40,
          title: '特殊ダメージ40を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
