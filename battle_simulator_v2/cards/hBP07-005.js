/**
 * オーロ・クロニー (hBP07-005) 推しホロメン・青
 * 推しスキル「忘却の輪の上で」[-2][T1]: デッキ下から2枚引き、手札1枚アーカイブ (5.7.4 / Q730)
 * SP推しスキル「時間の典獄」[-4][G1]: センターが2nd〈オーロ・クロニー〉なら追加ターン (5.26.2 LIFO)
 */
const isCenter2ndKronii = (engine, idx) => {
  const c = engine.state.players[idx].center;
  return !!c && engine._nameIs(c.stack[0], 'オーロ・クロニー') && engine._hasBloomLevel(c, '2nd');
};

export default {
  number: 'hBP07-005',
  spOshiSkill: {
    name: '時間の典獄',
    aiSkip(engine, idx) {
      if (!isCenter2ndKronii(engine, idx)) return true;
      const p = engine.state.players[idx];
      const c = p.center;
      if (c.rested) return true;
      const canArt = (h) => !!h && !h.rested && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost));
      // アーツを撃てる見込みが全く無い局面（お休み・エール0〜1でコラボも攻撃不可）は暴発防止
      return !canArt(c) && (c.cheers || []).length < 2 && !canArt(p.collab);
    },
    ai: {
      value({ engine, idx, player }) {
        const myIdx = idx ?? engine.state.players.indexOf(player);
        if (!isCenter2ndKronii(engine, myIdx)) return -20;
        const c = player.center;
        if (!c || c.rested) return -20;
        const canArt = (h) => !!h && !h.rested && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost));
        if (canArt(c)) return 140;
        if ((c.cheers || []).length >= 2 || canArt(player.collab)) return 95;
        return -20;
      },
    },
    *run(ctx) {
      if (!isCenter2ndKronii(ctx.engine, ctx.playerIdx)) return;
      ctx.queueExtraTurn(ctx.playerIdx);
      ctx.log('時間の典獄: このターンの後にもう1回自分のターンを開始する');
    },
  },
  oshiSkill: {
    name: '忘却の輪の上で',
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length < 1,
    ai: {
      value({ engine, idx, player }) {
        if (player.deck.length < 1) return -20;
        // SP「時間の典獄」[HP-4] 未消費かつ HP<6 の間は温存（手札枯渇かつドロサポ無しの緊急時のみ使用）
        if (!player.usedSpOshiSkillThisGame && player.holoPower.length < 6) {
          const canPlayLimited = (player.limitedPlayedThisTurn || 0) < 1;
          const hasDrawSupport = (player.hand || []).some((c) => {
            if (c.kind !== 'support' || (c.limited && !canPlayLimited)) return false;
            const sdef = engine?.registry?.get?.(c.number)?.support;
            if (!sdef) return false;
            if (sdef.canUse && engine && idx != null && !sdef.canUse(engine._effectContext(idx, { sourceCard: c }))) return false;
            return /(枚(引|ドロー)|引き直|デッキ(から|の上)[^。]*手札に加える)/.test(c.supportText || '');
          });
          if (player.hand.length <= 1 && !hasDrawSupport) return 28;
          return -25;
        }
        return player.hand.length <= 4 ? 36 : 22;
      },
    },
    *run(ctx) {
      ctx.drawFromBottom(2);
      yield* ctx.payCost({ type: 'hand', count: 1, ability: false, title: 'アーカイブする手札1枚を選択' });
    },
  },
};
