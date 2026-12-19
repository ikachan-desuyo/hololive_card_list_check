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
    aiSkip: (engine, idx) => !engine._stageHolomems(engine.state.players[idx]).some((h) => engine._nameIs(h.stack[0], '雪花ラミィ')),
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '雪花ラミィ' },
        title: 'SP推しスキル: 対象の〈雪花ラミィ〉を選択',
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
