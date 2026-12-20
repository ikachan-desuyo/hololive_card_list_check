/** 獅白ぼたん (hBP03-019) 緑・1st */
export default {
  number: 'hBP03-019',
  ai: {
    roleTags: ['removal'],
    synergyWith: { names: ['角巻わため'] },
    confirmValue: ({ engine, idx }) => {
      const opp = engine.state.players[1 - idx];
      return opp.center || opp.collab ? 8 : -5;
    },
    bloomValue: ({ engine, idx }) => (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP03-019:歌う事は楽しい事' && m.ownerIdx === idx) ? 0 : 30),
  },
  bloomEffect: {
    name: '歌う事は楽しい事',
    *run(ctx) {
      if (ctx.oncePerTurnUsed('hBP03-019:歌う事は楽しい事')) return;
      const hasBackCheer = ctx.holomems('self', (e) => e.pos.zone === 'back' && e.holomem.cheers.length > 0).length > 0;
      let paid = { paid: false };
      if (hasBackCheer) {
        paid = yield* ctx.payCost({
          type: 'stageCheer',
          from: { zone: 'back' },
          count: 1,
          optional: true,
          title: 'バックホロメンのエール1枚をアーカイブして相手に特殊ダメージ30を与えますか？',
        });
      } else {
        // Q356: バックにエールが無くても〈SSRB〉等の置換ファンを身代わりにアーカイブ可能
        const reps = (ctx.sourceHolomem?.attachments || []).filter(
          (att) => ctx.engine.registry.get(att.number)?.cheerArchiveReplace,
        );
        if (reps.length > 0) {
          const ok = yield ctx.confirm('バックにエールがないため、かわりに〈SSRB〉をアーカイブして相手に特殊ダメージ30を与えますか？', 'アーカイブする', 'しない');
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
      ctx.markOncePerTurn('hBP03-019:歌う事は楽しい事');
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        amount: 30,
        title: '特殊ダメージ30を与える相手ホロメンを選択（センターかコラボ）',
      });
    },
  },
  arts: {
    'じゅるり': {
      *run(ctx) {
        if (!ctx.hasCards('hand', { name: '角巻わため' })) return;
        const ok = yield ctx.confirm('手札の〈角巻わため〉1枚を公開しデッキの下に戻してHP20回復しますか？');
        if (!ok) return;
        const [picked] = yield* ctx.returnCardsToDeck({
          from: 'hand',
          match: { name: '角巻わため' },
          count: 1,
          dest: 'bottom',
          reveal: true,
          order: false,
          title: 'デッキの下に戻す〈角巻わため〉を選択（公開）',
        });
        if (!picked) return;
        ctx.heal(ctx.sourceHolomem, 20);
      },
    },
  },
};
