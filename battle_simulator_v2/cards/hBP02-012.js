/**
 * 白上フブキ 1st (hBP02-012) 白・1st・HP100（#JP #1期生 #ゲーマーズ #ケモミミ #絵）
 *
 * ブルームエフェクト「ちょっと動かしますね」:
 *   自分のステージのマスコット1枚を、自分のホロメンに付け替えられる。
 *   解釈: 自分のステージのホロメンに付いているマスコット1枚を選び（任意）、
 *         別の付け先に移し替える。付け先の可否はエンジンの装着ルール
 *         engine._canAttachSupport で判定（既定はマスコット1枚だが、hBP02-013
 *         「みんなと一緒！」の hostAttachRule＝異なる名前2枚まで等も考慮される）。
 *         「まで」表現ではなく「付け替えられる」=任意。
 *
 * アーツ「力をかしてくださいね」(50+):
 *   このターンの間、自分のマスコットが付いている[センターホロメンとコラボホロメン]のアーツ+20。
 *   解釈: ターン中、センター/コラボにいて、かつマスコットが付いているホロメンのアーツ+20
 *         （addTurnModifier で動的判定。位置・装着状態は毎回 match で評価される）。
 */
export default {
  number: 'hBP02-012',
  ai: { bloomValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => (h.attachments || []).some((a) => a.supportType === 'マスコット')) ? 24 : 0) },
  bloomEffect: {
    name: 'ちょっと動かしますね',
    *run(ctx) {
      // 自分のステージでマスコットが付いているホロメンを集める
      const sources = ctx.holomems('self', (e) =>
        e.holomem.attachments.some((a) => a.supportType === 'マスコット'));
      if (sources.length === 0) {
        ctx.log('ステージにマスコットが付いていない');
        return;
      }
      // 付いているマスコット候補一覧（どのホロメンに付いているかを保持）
      const mascots = [];
      for (const e of sources) {
        for (const a of e.holomem.attachments) {
          if (a.supportType === 'マスコット') mascots.push({ card: a, from: e.holomem });
        }
      }
      const picked = yield ctx.chooseCard({
        cards: mascots.map((m) => m.card),
        title: '付け替えるマスコットを選択',
        optional: true,
      });
      if (!picked) return;
      const entry = mascots.find((m) => m.card === picked);
      const from = entry.from;
      // 付け替え先（エンジンの装着ルールで判定。元の付け先と同じでも意味が無いので除外）
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.holomem !== from
          && ctx.engine._canAttachSupport(e.holomem, picked),
        title: `${picked.name} を付け替えるホロメンを選択`,
        optional: true,
      });
      if (!target) return;
      // 元の付け先から外す
      const idx = from.attachments.indexOf(picked);
      if (idx !== -1) from.attachments.splice(idx, 1);
      // 新しい付け先へ
      ctx.attachSupport(picked, target.holomem);
    },
  },
  arts: {
    '力をかしてくださいね': {
      *run(ctx) {
        // 2026-03-13 裁定変更: 解決時にセンター/コラボにいたマスコット付きホロメン個体に固定
        const targets = [ctx.player.center, ctx.player.collab]
          .filter((h) => h && h.attachments.some((a) => a.supportType === 'マスコット'));
        if (targets.length === 0) return;
        const targetUids = targets.map((h) => h.uid).filter((u) => u != null);
        const allHaveUid = targetUids.length === targets.length;
        ctx.addTurnModifier({
          kind: 'artsPlus',
          amount: 20,
          ownerIdx: ctx.playerIdx,
          ...(allHaveUid ? { targetUids } : {}),
          match: (h) => (allHaveUid ? targetUids.includes(h?.uid) : targets.includes(h)),
          description: 'このターン、解決時にマスコット付きのセンター/コラボホロメンのアーツ+20',
        });
      },
    },
  },
};
