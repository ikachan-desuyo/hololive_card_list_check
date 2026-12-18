/** ティラノサウルス（ツール / hBP10-100 / Q812-813） */
function is2ndAki(holomem, eng) {
  return !!holomem && eng._hasBloomLevel(holomem, '2nd') && eng._nameIs(holomem.stack[0], 'アキ・ローゼンタール');
}

export default {
  number: 'hBP10-100',
  attached: {
    hpPlus: (holomem, eng) => (is2ndAki(holomem, eng) ? 300 : 0),
    canUseArts: (holomem, _art, eng, idx) => (!is2ndAki(holomem, eng) || !!eng.state.players[idx].collab),
    downLifeAdd: (holomem, eng) => (is2ndAki(holomem, eng) ? 2 : 0),
  },
  ai: { roleTags: ['wall', 'comboPiece'], playValue: 80, synergyWith: { names: ['アキ・ローゼンタール'], tags: ['恐竜'] } },
};
