/**
 * ビーチボール (hEB01-033) サポート・ツール
 *
 * このツールが付いている#サマーを持つホロメンのアーツ+10。
 * このツールが付いているホロメンがアーツを使った時、
 * このツールを自分の#サマーを持つ[センターホロメンかコラボホロメン]に付け替えられる。
 */
export default {
  number: 'hEB01-033',
  attached: {
    artsPlus(holomem) {
      return (holomem.stack[0].tags || []).includes('サマー') ? 10 : 0;
    },
    *onHostArtsUse(ctx) {
      const host = ctx.sourceHolomem;
      const tool = ctx.sourceCard;
      if (!host || !tool || !host.attachments.includes(tool)) return;
      const targets = ctx.findHolomems(
        'self',
        (e) =>
          (e.pos.zone === 'center' || e.pos.zone === 'collab') &&
          e.holomem !== host &&
          ctx.hasTag(e.top, 'サマー') &&
          ctx.engine._canAttachSupport(e.holomem, tool),
      );
      if (targets.length === 0) return;
      const dest = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => targets.some((t) => t.holomem === e.holomem),
        optional: true,
        title: 'ビーチボールを付け替える#サマーの前衛ホロメンを選択',
      });
      if (!dest) return;
      const i = host.attachments.indexOf(tool);
      if (i !== -1) {
        host.attachments.splice(i, 1);
        dest.holomem.attachments.push(tool);
        ctx.log(`${tool.name} を ${dest.top.name} に付け替えた`);
      }
    },
  },
  ai: {
    playValue: 25,
    roleTags: ['comboPiece'],
    synergyWith: { tags: ['サマー'] },
  },
};
