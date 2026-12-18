/**
 * ハトタウロス (hBP07-106) サポート・マスコット
 * HP+20。〈大神ミオ〉コラボ時、自身をデッキ上に戻してアーカイブのホロメン1枚を手札へ
 */
export default {
  number: 'hBP07-106',
  attached: { hpPlus: () => 20 },
  triggers: {
    *onCollab(ctx) {
      const host = ctx.sourceHolomem;
      const self = ctx.sourceCard;
      if (!host || !self || !ctx.nameIs(host.stack[0], '大神ミオ')) return;
      const ok = yield ctx.confirm('ハトタウロスをデッキの上に戻して、アーカイブのホロメン1枚を手札に戻す？');
      if (!ok) return;
      const i = host.attachments.indexOf(self);
      if (i === -1) return;
      host.attachments.splice(i, 1);
      ctx.deckToTop([self]);
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen' }, count: 1,
        title: 'アーカイブから手札に戻すホロメンを選択',
      });
    },
  },
};
