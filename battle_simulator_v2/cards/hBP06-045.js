/** ハコス・ベールズ (hBP06-045) 赤・2nd */
export default {
  number: 'hBP06-045',
  ai: { roleTags: ['recycle', 'removal', 'finisher'], synergyWith: { numbers: ['hBP06-005'] } },
  arts: {
    'カオスリローデッド': {
      *run(ctx) {
        const avail = ctx.countCards('archive', { kind: 'holomen' });
        if (avail === 0) return;
        const ret = yield* ctx.returnCardsToDeck({
          from: 'archive',
          match: { kind: 'holomen' },
          min: 1,
          max: Math.min(5, avail),
          dest: 'bottom',
          order: true,
          title: 'デッキの下に戻すアーカイブのホロメンを選択（1～5枚）',
        });
        if (ret.length > 0) ctx.addArtBonus(ret.length * 10, `ホロメン${ret.length}枚をデッキ下へ`);
      },
    },
    '💥¡¡SSꓵHƆSꓶƎԀԀOꓷ💥': {
      *run(ctx) {
        if (ctx.player.spOshiSkillUsedInfo?.oshiNumber !== 'hBP06-005') return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 100,
          title: '特殊ダメージ100を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
