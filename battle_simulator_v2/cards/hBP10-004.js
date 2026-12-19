/** 儒烏風亭らでん（推し / hBP10-004） */
export default {
  number: 'hBP10-004',
  oshiStageSkill: {
    // 知識あふれる文化人 (6.2.1.12 / Q777): ゲーム開始前にデッキ上10枚を1枚ずつホロパワーへ
    onGameStart(ctx) {
      ctx.millToHoloPower(10);
    },
  },
  oshiSkill: {
    cost: 3,
    aiSkip(engine, idx) {
      const col = engine.state.players[idx].collab;
      return !col || !(col.stack[0].tags || []).includes('ReGLOSS');
    },
    *run(ctx) {
      const col = ctx.player.collab;
      if (!col || !ctx.hasTag(col.stack[0], 'ReGLOSS')) return;
      const archived = ctx.player.archive.slice(-3);
      if (archived.length === 0) return;
      const picked = yield ctx.chooseCard({
        cards: archived,
        title: 'アーカイブしたホロパワーから手札に加えるカードを選択',
        optional: false,
      });
      if (picked) {
        ctx.removeFromArchive(picked);
        ctx.addToHand(picked, { reveal: false });
      }
    },
  },
  ai: {
    roleTags: ['recycle', 'comboPiece'],
    synergyWith: { names: ['儒烏風亭らでん'], tags: ['ReGLOSS', '文化'] },
  },
};
