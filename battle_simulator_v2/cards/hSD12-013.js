/** モココ・アビスガード (hSD12-013) 赤・Debut・HP130 */
export default {
  number: 'hSD12-013',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].back.length >= 2 ? 12 : -5) },
  collabEffect: {
    name: 'ハッピー☆パピー -MOCOCO-',
    *run(ctx) {
      const stage = ctx.holomems('self');
      if (stage.length === 0 || !stage.every((e) => ctx.hasTag(e.top, 'Advent'))) return;
      const ret = yield* ctx.returnCardsToDeck({
        from: 'stage',
        match: { zone: 'back', level: 'Debut' },
        count: 1, dest: 'bottom', optional: true,
        title: 'デッキの下に戻すバックの Debut ホロメンを選択（戻すと2枚引く）',
      });
      if (ret.length > 0) ctx.draw(2);
    },
  },
};
