/** オーロ・クロニー (hBP01-095) 青・2nd */
export default {
  number: 'hBP01-095',
  ai: { roleTags: ['disrupt', 'comboPiece'] },
  collabEffect: {
    name: '巻き戻し',
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'opp',
        filter: (e) => e.pos.zone === 'back' && e.holomem.stack.some((c) => ctx.isBloomLevel(c, 'Debut')),
        title: 'Debutホロメンに戻す相手のバックホロメンを選択',
      });
      if (entry) yield* ctx.returnToDebut(entry.holomem);
    },
  },
  arts: {
    '早送り': {
      *run(ctx) {
        // 5.14.1.1 / Q769: 互いの最初のターンは効果を含め一切Bloom不可
        if (ctx.player.turnCount <= 1) return;
        const turn = ctx.state.turn;
        // 5.14.1.2 / Q814: 「このターンに出した」は上書きするが、既にBloom済み・裏向きは不可
        const targets = ctx.holomems('self', (e) =>
          e.pos.zone === 'back'
          && !e.holomem.faceDown
          && e.holomem.bloomedTurn !== turn
          && ctx.isBloomLevel(e.holomem, 'Debut')
          && e.holomem.placedTurn === turn);
        const candidates = ctx.player.hand.filter((c) =>
          c.kind === 'holomen' && ctx.isBloomLevel(c, '1st')
          && targets.some((e) => ctx.nameIs(c, e.top.name) && c.hp > e.holomem.damage));
        if (targets.length === 0 || candidates.length === 0) return;
        const ok = yield ctx.confirm('このターンに出したDebutホロメンをBloomさせますか？');
        if (!ok) return;
        const card = yield ctx.chooseCard({ cards: candidates, title: 'Bloomさせる1stホロメンを選択' });
        if (!card) return;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => e.pos.zone === 'back'
            && !e.holomem.faceDown
            && e.holomem.bloomedTurn !== turn
            && ctx.isBloomLevel(e.holomem, 'Debut')
            && e.holomem.placedTurn === turn
            && ctx.nameIs(card, e.top.name)
            && card.hp > e.holomem.damage,
          title: 'Bloomさせるホロメンを選択',
        });
        if (!entry) return;
        ctx.removeFromHand(card);
        const h = entry.holomem;
        h.stack.unshift(card);
        h.bloomedTurn = turn;
        ctx.log(`${h.stack[1].name} → ${card.name}〔1st〕にBloom（効果による）`);
        // Q94 / Q364: ブルームエフェクト等はアーツ処理後のチェックタイミングで解決するため待機キューに積む
        const def = ctx.engine.registry.get(card.number)?.bloomEffect;
        if (def) {
          const bctx = ctx.engine._effectContext(ctx.playerIdx, { sourceCard: card, sourceHolomem: h });
          if (!def.canUse || def.canUse(bctx)) {
            ctx.log(`《ブルームエフェクト》${def.name}（アーツ解決後に待機）`);
            ctx.engine._enqueueTrigger({
              ownerIdx: ctx.playerIdx,
              run: def.run,
              label: `${card.name}: ブルームエフェクト「${def.name}」`,
              opts: { playerIdx: ctx.playerIdx, sourceCard: card, sourceHolomem: h },
            });
          }
        }
        for (const att of [...h.attachments]) {
          const atrig = ctx.engine.registry.get(att.number)?.triggers?.onBloom;
          if (atrig) {
            ctx.engine._enqueueTrigger({
              ownerIdx: ctx.playerIdx,
              run: atrig,
              label: `${att.name}: onBloom`,
              opts: { playerIdx: ctx.playerIdx, sourceCard: att, sourceHolomem: h },
            });
          }
        }
      },
    },
  },
};
