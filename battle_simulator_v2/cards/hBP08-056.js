/**
 * フワワ・アビスガード (hBP08-056) 青・1st・HP160
 * コラボエフェクト「ドキドキDoggy -Fuwawa-」: デッキから1st〈モココ・アビスガード〉1枚サーチ
 */
function mococo1stSearchValue(engine, player) {
  if (player.deck.length === 0) return 0;
  // 非チート: 公開領域＋手札（ステージのstack・手札・アーカイブ）に見えている1st〈モココ〉枚数から期待値を推定
  const isMococo1st = (c) => c && c.kind === 'holomen' && engine._hasBloomLevel(c, '1st')
    && (engine._nameIs(c, 'モココ・アビスガード') || engine._nameIs(c, 'FUWAMOCO'));
  let seen = 0;
  for (const c of player.hand || []) if (isMococo1st(c)) seen++;
  for (const c of player.archive || []) if (isMococo1st(c)) seen++;
  for (const h of engine._stageHolomems(player)) {
    for (const c of h.stack || []) if (isMococo1st(c)) seen++;
  }
  if (seen >= 8) return 10;
  if (seen >= 6) return 28;
  const hasMococoDebutOnStage = engine._stageHolomems(player)
    .some((h) => engine._hasBloomLevel(h, 'Debut') && engine._nameIs(h.stack[0], 'モココ・アビスガード'));
  return hasMococoDebutOnStage ? 62 : 48;
}

export default {
  number: 'hBP08-056',
  ai: { collabValue: ({ engine, player }) => mococo1stSearchValue(engine, player) },
  collabEffect: {
    name: 'ドキドキDoggy -Fuwawa-',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '1st', name: 'モココ・アビスガード' },
        title: '手札に加える1stホロメンの〈モココ・アビスガード〉を選択',
      });
    },
  },
};
