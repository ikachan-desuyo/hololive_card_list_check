/**
 * 星街すいせい (hBP01-081) 青・2nd・HP210（#JP #0期生 #歌）
 * コラボエフェクト「空を駆ける光」:
 *   自分のエールデッキの上から1枚を、自分の青ホロメンに送る。
 * アーツ「輝く彗星」(60+ / 青青青無 / 特攻 赤+50)（2024-09-13 エラッタ / Q205 / SR_02 文面準拠）:
 *   このホロメンの青エール2枚をアーカイブできる：
 *   このホロメンに重なっているホロメン1枚につき、このアーツ+60。
 *   その後、このアーツの対象を相手のバックホロメン1人に変更できる。
 *
 * 実装メモ:
 *   - コスト「青エール2枚をアーカイブできる」を払った場合のみ、①重なっているホロメン
 *     （4.4.8: スタック最上段を除いた枚数）1枚につきアーツ+60、②相手バックへの対象変更が可能。
 *     コスト未払いではバックを対象にできない (Q205) ため extraTargetZones は使わず redirectTargets で変更する。
 */
export default {
  number: 'hBP01-081',
  ai: { collabValue: ({ engine, player }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => engine._hasColor(h, '青')) ? 32 : 0) },
  collabEffect: {
    name: '空を駆ける光',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const filter = (e) => ctx.engine._hasColor(e.holomem, '青');
      if (ctx.holomems('self', filter).length === 0) return;
      // Q65/Q76 準拠: エールの色を確認してから送るホロメンを選ぶ
      const [cheer] = ctx.lookTopCheerDeck(1);
      if (!cheer) return;
      ctx.flashReveal(cheer);
      ctx.log(`${ctx.player.name}: エールデッキから ${cheer.name} を公開`);
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter,
        title: `公開した ${cheer.name} を送る青ホロメンを選択`,
      });
      if (target) ctx.sendRevealedCheer(cheer, target.holomem);
      else ctx.cheerDeckToBottom([cheer]);
    },
  },
  arts: {
    '輝く彗星': {
      redirectTargets(ctx) {
        return ctx._redirectArtTargets || null;
      },
      *run(ctx) {
        // コスト: このホロメンの青エール2枚をアーカイブできる（色エイリアス考慮）
        const blueCheers = (ctx.sourceHolomem?.cheers || []).filter(
          (c) => ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('青'),
        );
        if (blueCheers.length < 2) return; // コストを払えない
        const stacked = Math.max(0, (ctx.sourceHolomem.stack.length || 1) - 1);
        const oppBack = ctx.holomems('opp', (e) => e.pos.zone === 'back');
        if (stacked === 0 && oppBack.length === 0) return; // 加算もバック対象変更も起きない
        const extraNote = oppBack.length > 0 ? '／相手バックへ対象変更可' : '';
        const ok = yield ctx.confirm(
          `青エール2枚をアーカイブしてこのアーツ+${stacked * 60}${extraNote}しますか？`,
          '発動する',
          '発動しない',
          {
            intent: 'optionalCheerCost',
            cheerCostType: 'selfCheer',
            cheerCostCount: 2,
            sourceHolomem: ctx.sourceHolomem,
            bonusArtsDamage: stacked * 60,
          },
        );
        if (!ok) return;
        const picked = yield ctx.chooseCards({
          cards: blueCheers,
          count: 2,
          title: 'コスト: アーカイブする青エールを選択（2枚）',
        });
        if (picked.length < 2) return;
        for (const cheer of picked) {
          yield* ctx.archiveCheer(ctx.sourceHolomem, cheer);
        }
        // 4.4.8 / 2024-09-13 エラッタ: 重なっているホロメン（最上段を除く）1枚につき +60
        const recount = Math.max(0, (ctx.sourceHolomem.stack.length || 1) - 1);
        if (recount > 0) ctx.addArtBonus(recount * 60, '重なっているホロメン1枚につき+60');
        // Q205 / SR_02: コスト支払い後、対象を相手バック1人に変更できる（任意）
        const oppBackAfter = ctx.holomems('opp', (e) => e.pos.zone === 'back');
        if (oppBackAfter.length > 0) {
          const newTarget = yield ctx.chooseHolomem({
            side: 'opp',
            filter: (e) => e.pos.zone === 'back',
            optional: true,
            intent: 'damage',
            title: 'アーツの対象を変更する相手バックホロメンを選択（変更しないも可）',
          });
          if (newTarget) ctx._redirectArtTargets = [newTarget.holomem];
        }
      },
    },
  },
};
