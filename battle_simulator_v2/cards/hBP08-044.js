/**
 * 小鳥遊キアラ (hBP08-044) 赤・2nd・HP170
 * ギフト「光、再び灯りて」: メインにアーカイブホロメン10+ならアーカイブのこのカードでBloom可（Q656: 同名〈小鳥遊キアラ〉のみ）
 * アーツ「不敵なるファイヤーフォーゲル」(100): デッキ上1〜3枚をアーカイブ
 */
export default {
  number: 'hBP08-044',
  archiveActivatedAbilities: [{
    name: '光、再び灯りて',
    canUse(ctx) {
      const self = ctx.sourceCard;
      if (ctx.countCards('archive', { kind: 'holomen' }) < 10) return false;
      return ctx.holomems('self', (e) => ctx.nameIs(e.top, '小鳥遊キアラ') && ctx.engine._canBloom(e.holomem, self)).length > 0;
    },
    *run(ctx) {
      const self = ctx.sourceCard;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.nameIs(e.top, '小鳥遊キアラ') && ctx.engine._canBloom(e.holomem, self),
        title: `${self.name} でBloomさせる自分の〈小鳥遊キアラ〉を選択`,
      });
      if (!entry) return;
      ctx.removeFromArchive(self);
      entry.holomem.stack.unshift(self);
      entry.holomem.bloomedTurn = ctx.state.turn;
      ctx.player.bloomedFromArchiveThisTurn = true;
      ctx.log(`${entry.holomem.stack[1].name} → ${self.name}〔${self.bloomLevel}〕にBloom（アーカイブから）`);
      const bdef = ctx.engine.registry.get(self.number)?.bloomEffect;
      if (bdef) {
        const bctx = ctx.engine._effectContext(ctx.playerIdx, { sourceCard: self, sourceHolomem: entry.holomem });
        if (!bdef.canUse || bdef.canUse(bctx)) {
          ctx.log(`《ブルームエフェクト》${bdef.name}`);
          yield* bdef.run(bctx);
        }
      }
    },
  }],
  arts: {
    '不敵なるファイヤーフォーゲル': {
      *run(ctx) {
        if (ctx.player.deck.length === 0) return;
        yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, match: () => true, dest: 'archive' });
        for (let count = 1; count < 3 && ctx.player.deck.length > 0; count++) {
          const more = yield ctx.confirm(
            `デッキの上からさらに1枚アーカイブする？（現在${count}枚／最大3枚）`,
            'アーカイブする', 'やめる');
          if (!more) break;
          yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, match: () => true, dest: 'archive' });
        }
      },
    },
  },
};
