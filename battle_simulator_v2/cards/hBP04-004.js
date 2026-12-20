/** 雪花ラミィ (hBP04-004) 推しホロメン */
import { EffectContext } from '../core/effects/context.js';

export default {
  number: 'hBP04-004',
  ai: { roleTags: ['recycle', 'removal', 'draw'], synergyWith: { names: ['雪花ラミィ'] } },
  onDownOshiSkill: {
    cost: 1,
    title: '推しスキル「愛してる」: ダウンしたホロメンのファン1枚を手札に戻しますか？',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      return engine.state.turnPlayer !== ownerIdx
        && p.usedOshiSkillThisTurn < engine._oshiSkillCap(ownerIdx)
        && p.holoPower.length >= 1
        && downedHolomem.attachments.some((a) => a.supportType === 'ファン');
    },
    *run(ctx) {
      const h = ctx.downedHolomem;
      if (!h) return;
      const fans = h.attachments.filter((a) => a.supportType === 'ファン');
      if (fans.length === 0) return;
      const fan = fans.length === 1
        ? fans[0]
        : yield ctx.chooseCard({ cards: fans, title: '手札に戻すファン1枚を選択' });
      if (!fan) return;
      const i = h.attachments.indexOf(fan);
      if (i !== -1) h.attachments.splice(i, 1);
      ctx.addToHand(fan, { reveal: false });
      ctx.log(`推しスキル「愛してる」: ${fan.name} を手札に戻した`);
    },
  },
  spOshiSkill: {
    aiSkip: (engine, idx) => {
      const p = engine.state.players[idx];
      const lamys = engine._stageHolomems(p).filter((h) => engine._nameIs(h.stack[0], '雪花ラミィ'));
      return !lamys.some((h) => {
        if (h.rested) return false;
        const top = h.stack[0];
        const hasArtSp = (top.arts || []).some((a) => /特殊ダメージ/.test(a.text || '') && engine._canPayCheers(h.cheers, a.cost));
        const hasCollabSp = engine._zoneOf(h) === 'back' && !p.usedCollabThisTurn && !p.collab
          && (top.keywords || []).some((k) => /コラボ/.test(k.subtype || '') && /特殊ダメージ/.test(k.text || ''))
          && engine._stageHolomems(p).some((x) => engine._nameIs(x.stack[0], '雪花ラミィ') && (x.attachments || []).some((a) => engine._nameIs(a, '雪民')));
        return hasArtSp || hasCollabSp;
      });
    },
    ai: {
      value: ({ engine, player, opp }) => {
        const stage = engine._stageHolomems(player);
        const oppTargets = engine._stageHolomems(opp);
        if (oppTargets.length === 0) return -20;
        const hasYukimin = stage.some((x) => engine._nameIs(x.stack[0], '雪花ラミィ') && (x.attachments || []).some((a) => engine._nameIs(a, '雪民')));
        let best = -20;
        for (const h of stage) {
          if (h.rested || !engine._nameIs(h.stack[0], '雪花ラミィ')) continue;
          const top = h.stack[0];
          const zone = engine._zoneOf(h);
          const arts = top.arts || [];
          const hasPayableLifeArt = arts.some((a) => /特殊ダメージ/.test(a.text || '') && !/ライフは減らない/.test(a.text || '') && engine._canPayCheers(h.cheers, a.cost));
          const hasPayableNoLifeArt = arts.some((a) => /特殊ダメージ/.test(a.text || '') && /ライフは減らない/.test(a.text || '') && engine._canPayCheers(h.cheers, a.cost));
          if (hasPayableLifeArt && (zone === 'center' || zone === 'collab')) {
            best = Math.max(best, 85);
          } else if (zone === 'back' && !player.usedCollabThisTurn && !player.collab && hasYukimin && (top.keywords || []).some((k) => /コラボ/.test(k.subtype || '') && /特殊ダメージ/.test(k.text || ''))) {
            best = Math.max(best, 48);
          } else if (hasPayableNoLifeArt && (zone === 'center' || zone === 'collab')) {
            best = Math.max(best, 36);
          }
        }
        return best;
      },
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '雪花ラミィ' },
        title: 'SP推しスキル: 対象の〈雪花ラミィ〉を選択',
        intent: 'specialDmgBuffTarget',
      });
      if (!entry) return;
      const chosen = entry.holomem;
      ctx.addTurnModifier({
        kind: 'specialDmgPlus',
        amount: 100,
        ownerIdx: ctx.playerIdx,
        targetUids: chosen.uid != null ? [chosen.uid] : undefined,
        match: (h) => h === chosen,
        description: '選んだ〈雪花ラミィ〉の特殊ダメージ+100（このターン）',
      });
      ctx.addTurnModifier({
        kind: 'onSourceDown',
        ownerIdx: ctx.playerIdx,
        targetUids: chosen.uid != null ? [chosen.uid] : undefined,
        match: (h) => h === chosen,
        description: '選んだホロメンが相手をダウンさせた時、2枚ドロー（このターン）',
        onDown: (engine) => { new EffectContext(engine, ctx.playerIdx, {}).draw(2); },
      });
    },
  },
};
