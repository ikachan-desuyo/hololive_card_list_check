/**
 * ときのそら (hEB01-010) 2nd・赤・#サマー
 * ブルームエフェクト「今日は、いつもの道も特別だね」:
 *   [センターポジション限定]サイコロを1回振れる。奇数なら、相手のバックホロメン1人を選ぶ。
 *   相手のセンターホロメンと選んだホロメンを交代させる。
 * アーツ「振り返れば、いつもあなたが。」100:
 *   自分のバックのアクティブな2nd〈ときのそら〉1人をお休みさせることができる：
 *   このホロメンはアーツを使った後、同じアーツをもう1回使う。（Q780 連鎖抑止）
 */
export default {
  number: 'hEB01-010',
  bloomEffect: {
    name: '今日は、いつもの道も特別だね',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      const ok = yield ctx.confirm('サイコロを1回振りますか？', '振る', '振らない');
      if (!ok) return;
      const v = yield* ctx.rollDice();
      if (v % 2 === 1) {
        yield* ctx.swapStage('opp', { zone: 'center' }, { zone: 'back' }, {
          title: '相手のセンターと交代させるバックホロメンを選択',
        });
      }
    },
  },
  arts: {
    '振り返れば、いつもあなたが。': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        if (!self) return;
        // 既に再アーツ権を持つ／消費済みの場合は連鎖しないため無駄なコスト提示を抑止 (Q780)
        const hasReArts = ctx.state.modifiers.some(
          (m) => m.kind === 'reArts' && m.ownerIdx === ctx.playerIdx && m.targetUids?.includes(self.uid),
        );
        if (hasReArts) return;
        const paid = yield* ctx.payCost({
          type: 'restHolomem',
          from: { zone: 'back', level: '2nd', name: 'ときのそら', rested: false },
          count: 1,
          optional: true,
          title: 'バックのアクティブな2nd〈ときのそら〉1人をお休みさせて同じアーツをもう1回使いますか？',
        });
        if (paid.paid) {
          ctx.addTurnModifier({
            kind: 'reArts',
            ownerIdx: ctx.playerIdx,
            used: false,
            targetUids: [self.uid],
            match: (h) => h === self,
            description: '振り返れば、いつもあなたが。: 同じアーツをもう1回使う',
          });
        }
      },
    },
  },
  ai: {
    bloomValue: ({ engine, player, holomem }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return holomem && engine._zoneOf(holomem) === 'center' && (opp?.back || []).length > 0 ? 20 : 0; },
    confirmValue: ({ opp }) => (opp?.back?.length > 0 ? 1 : 0),
    roleTags: ['disrupt', 'finisher'],
    synergyWith: { names: ['ときのそら'] },
  },
};
