/** フレンド (hBP01-117) サポート・マスコット */
export default {
  number: 'hBP01-117',
  ai: { synergyWith: { names: ['七詩ムメイ'] } },
  attached: {
    artsPlus() { return 10; },
  },
  onDamageReceivedReact: {
    title: 'フレンドをアーカイブして受けるダメージ-30？',
    yesLabel: 'アーカイブする（-30）',
    canUse(engine, info) {
      return engine._nameIs(info.target.stack[0], '七詩ムメイ')
        && engine.state.turnPlayer !== info.defIdx
        && info.dmg > 0;
    },
    apply(engine, info) {
      const t = info.target;
      const i = t.attachments.indexOf(info.attachedCard);
      if (i !== -1) {
        t.attachments.splice(i, 1);
        engine.state.players[info.defIdx].archive.push(info.attachedCard);
        engine.log(`${t.stack[0].name}: フレンドをアーカイブ → 受けるダメージ-30`);
      }
      return Math.max(0, info.dmg - 30);
    },
  },
};
