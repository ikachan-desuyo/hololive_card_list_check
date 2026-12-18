/** 戌神ころね (hBP06-069) 紫・1st */
export default {
  number: 'hBP06-069',
  ai: { roleTags: ['draw', 'finisher'], synergyWith: { names: ['ゆび'] } },
  collabEffect: {
    name: 'こぉねのことだけ見ててね？♡',
    *run(ctx) {
      if (ctx.findHolomems('self', { hasAttachment: { name: 'ゆび' } }).length > 0) ctx.draw(1);
    },
  },
  arts: {
    'しばきあげパンチング': {
      dmgBonus: (ctx) => ctx.engine.state.modifiers.some((m) =>
        m.kind === 'activatedByOshiSkill' && m.skillName === '無限の体力' && (!m.match || m.match(ctx.sourceHolomem)))
        ? 50 : 0,
    },
  },
};
