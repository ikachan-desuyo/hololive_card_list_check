/**
 * 大神ミオ (hBP07-029) 緑・2nd・HP200
 * ギフト「緑の地母神」[T1]: 相手ターン被弾時、サポート付きならHP50回復 (Q593)
 * アーツ「Upright Leading」(130+): デッキ上1枚アーカイブ可→ホロメンならエールデッキ上1枚送付／サポートなら+50
 */
export default {
  number: 'hBP07-029',
  onDamageReceivedForced(holomem, engine, ownerIdx) {
    if (engine.state.turnPlayer === ownerIdx) return;
    if (holomem.damage >= engine.effectiveHp(holomem)) return;
    const key = 'hBP07-029:heal';
    if (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === key && m.ownerIdx === ownerIdx && (!m.target || m.target === holomem))) return;
    if (holomem.attachments.length === 0) return;
    engine.state.modifiers.push({ duration: 'turn', kind: 'oncePerTurnUsed', key, ownerIdx, target: holomem });
    const before = holomem.damage;
    holomem.damage = Math.max(0, holomem.damage - 50);
    if (holomem.damage !== before) {
      engine.log(`大神ミオ「緑の地母神」: HP50回復（ダメージ ${before} → ${holomem.damage}）`);
    }
  },
  arts: {
    'Upright Leading': {
      *run(ctx) {
        if (ctx.player.deck.length === 0) return;
        const ok = yield ctx.confirm('デッキの上から1枚をアーカイブしますか？');
        if (!ok) return;
        const { revealed } = yield* ctx.revealTopDeckAndProcess({
          count: 1, useRevealBonus: false, match: () => true, dest: 'archive',
        });
        const card = revealed[0];
        if (!card) return;
        if (card.kind === 'holomen') {
          const target = yield ctx.chooseHolomem({ side: 'self', title: 'エールを送る自分のホロメンを選択' });
          if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
        } else if (card.kind === 'support') {
          ctx.addArtBonus(50, 'アーカイブしたカードがサポート');
        }
      },
    },
  },
};
