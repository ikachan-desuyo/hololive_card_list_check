/** ときのそら (hBP05-013) 白・2nd */
export default {
  number: 'hBP05-013',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['0期生'] } },
  auraArtsPlus(src, target, engine) {
    const z = engine._zoneOf(src);
    if (z !== 'center' && z !== 'collab') return 0;
    return (target.stack[0].tags || []).includes('0期生') ? 30 : 0;
  },
};
