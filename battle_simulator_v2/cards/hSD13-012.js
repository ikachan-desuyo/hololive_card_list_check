/** ジジ・ムリン (hSD13-012) 黄・1st・HP170 */
export default {
  number: 'hSD13-012',
  ai: { roleTags: ['wall'] },
  onDamageReceivedReact: {
    title: '重なっているホロメン1枚をアーカイブして、このターン自分のバックを特殊ダメージ無効に？',
    yesLabel: 'アーカイブする（バック全員 特殊ダメージ無効）',
    canUse(eng, info) {
      if (info.kind !== 'special' || eng.state.turnPlayer === info.defIdx) return false;
      if (eng._zoneOf(info.target) !== 'back') return false;
      return (info.reactor?.stack?.length || 0) >= 2;
    },
    apply(eng, info) {
      const reactor = info.reactor;
      const archived = reactor.stack.pop();
      eng.state.players[info.defIdx].archive.push(archived);
      eng.log(`${reactor.stack[0].name}: 重なっている${archived.name}をアーカイブ → このターン自分のバックは特殊ダメージを受けない`);
      const mod = {
        duration: 'turn', kind: 'damageImmune', ownerIdx: info.defIdx,
        matchKind: 'special', match: (_h, zone) => zone === 'back',
        description: '自分のバックは特殊ダメージを受けない',
      };
      eng.effects?.stampModifier?.(mod);
      eng.state.modifiers.push(mod);
      return 0;
    },
  },
};
