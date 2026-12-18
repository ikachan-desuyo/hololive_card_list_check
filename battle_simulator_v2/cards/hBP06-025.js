/** 風真いろは (hBP06-025) 緑・1st */
export default {
  number: 'hBP06-025',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['秘密結社holoX'] } },
  auraArtsPlus(src, target, engine) {
    const z = engine._zoneOf(src);
    if ((z !== 'center' && z !== 'collab') || target === src) return 0;
    return (target.stack[0].tags || []).includes('秘密結社holoX') ? 20 : 0;
  },
};
