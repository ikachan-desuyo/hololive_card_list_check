/**
 * ときのそら (hEB01-009) 2nd・赤・#サマー
 * コラボエフェクト「この歌は、あなたのために。」:
 *   自分のデッキから、2nd〈ときのそら〉1枚を公開し、手札に加える。そしてデッキをシャッフルする。
 * アーツ「誰より、特別だって気づいてる？」50:
 *   自分のアーカイブのホロメン1～3枚をデッキに戻してシャッフルする。その後、自分のデッキを1枚引く。
 */
export default {
  number: 'hEB01-009',
  collabEffect: {
    name: 'この歌は、あなたのために。',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '2nd', name: 'ときのそら' },
        count: 1,
        reveal: true,
        shuffle: true,
      });
    },
  },
  arts: {
    '誰より、特別だって気づいてる？': {
      *run(ctx) {
        yield* ctx.returnCardsToDeck({
          from: 'archive',
          match: { kind: 'holomen' },
          min: 1,
          max: 3,
          dest: 'shuffle',
          order: false,
          optional: false,
          title: 'デッキに戻すアーカイブのホロメンを選択（1～3枚）',
        });
        ctx.draw(1);
      },
    },
  },
  ai: {
    collabValue: ({ player }) => (player.deck.length > 0 ? 50 : 0),
    roleTags: ['search', 'recycle', 'draw'],
    synergyWith: { names: ['ときのそら'] },
  },
};
