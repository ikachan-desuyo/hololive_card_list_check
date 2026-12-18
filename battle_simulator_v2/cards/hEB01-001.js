/**
 * ときのそら (hEB01-001) 推しホロメン・赤 ライフ5
 *
 * 推しステージスキル「浜辺のヴィーナス」:
 *   自分のターンが終了する時、自分のセンターホロメンとコラボホロメンが〈ときのそら〉なら、
 *   自分のデッキの上から1枚をホロパワーにする。さらに、自分のステージに2ndホロメンがいるなら、
 *   自分のデッキを1枚引く。
 * 推しスキル「ロマンスは突然に」[ホロパワー:-4][ターンに1回]:
 *   自分のステージの〈ときのそら〉1人を選ぶ。選んだホロメンを、自分のデッキの〈ときのそら〉を使って
 *   Bloomさせる。そしてデッキをシャッフルする。このターンの間、選んだホロメンのアーツに必要な無色-1。
 *   ※Q762: 今ターン登場済み・今ターンBloom済みのホロメンにはBloom不可（5.14.1）。
 */
export default {
  number: 'hEB01-001',
  oshiStageSkill: {
    name: '浜辺のヴィーナス',
    onTurnEnd(ctx) {
      const p = ctx.player;
      if (!p.center || !ctx.nameIs(p.center.stack[0], 'ときのそら')) return;
      if (!p.collab || !ctx.nameIs(p.collab.stack[0], 'ときのそら')) return;
      ctx.millToHoloPower(1);
      if (ctx.findHolomems('self', { level: '2nd' }).length > 0) {
        ctx.draw(1);
      }
    },
  },
  oshiSkill: {
    name: 'ロマンスは突然に',
    canUse: () => true,
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !engine._stageHolomems(p).some((h) => engine._nameIs(h.stack[0], 'ときのそら'));
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.nameIs(e.top, 'ときのそら'),
        title: 'ロマンスは突然に: 対象の〈ときのそら〉を選択',
      });
      if (!entry) return;
      const target = entry.holomem;
      // Q762: 登場ターン制限・Bloomターン制限はどちらも維持する
      yield* ctx.bloomFromZone({
        from: 'deck',
        target: { only: [target] },
        match: { kind: 'holomen', name: 'ときのそら' },
        ignorePlacedThisTurn: false,
        ignoreBloomedThisTurn: false,
        optional: true,
        shuffle: true,
        title: 'デッキからBloomさせる〈ときのそら〉を選択',
      });
      ctx.addTurnModifier({
        kind: 'artsCostDelta',
        color: '無色',
        amount: 1,
        ownerIdx: ctx.playerIdx,
        targetUids: [target.uid],
        match: (h) => h === target,
        description: 'ロマンスは突然に: アーツ必要無色-1（このターン）',
      });
    },
  },
  ai: {
    roleTags: ['ramp', 'draw', 'search'],
    synergyWith: { names: ['ときのそら'] },
  },
};
