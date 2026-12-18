/**
 * ハコス・ベールズ (hBP07-045) 赤・1st・HP230・Buzz
 * アーツ「キミがいないと楽しくないもん」(20+): 手札1枚につき+20
 * ギフト「テンション上がってきた！」: [センター/コラボ限定]SP推しスキル使用時、デッキ上1枚をホロパワーへ
 */
export default {
  number: 'hBP07-045',
  arts: {
    'キミがいないと楽しくないもん': {
      dmgBonus: (ctx) => (ctx.player?.hand?.length || 0) * 20,
    },
  },
  triggers: {
    *onOshiSkillUsed(ctx) {
      if (!ctx.oshiSkillInfo?.sp) return;
      if (!ctx.inSourceZone('center', 'collab')) return;
      ctx.millToHoloPower(1);
    },
  },
};
