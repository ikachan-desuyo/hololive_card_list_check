/**
 * パヴォリア・レイネ (hBP08-031) 緑・Buzz・1st・HP250
 * ギフト「SPY-C1000」: [センター/コラボ限定][T1]自ターンに自エールアーカイブ時1ドロー
 * アーツ「GWS+」(60): エールデッキ上1枚アーカイブ→自ステージのエール1色につき自1人HP10回復
 */
export default {
  number: 'hBP08-031',
  onSelfCheerArchived(holomem, engine, ownerIdx) {
    if (engine.state.turnPlayer !== ownerIdx) return;
    const zone = engine._zoneOf(holomem);
    if (zone !== 'center' && zone !== 'collab') return;
    if (holomem._spy1000Turn === engine.state.turn) return;
    holomem._spy1000Turn = engine.state.turn;
    engine._effectContext(ownerIdx).draw(1);
  },
  arts: {
    'GWS+': {
      *run(ctx) {
        ctx.archiveCheerDeckTop(1);
        const colors = ctx.ownStageCheerColors();
        if (colors.length > 0) {
          yield* ctx.healTargets({
            target: {}, amount: 10, count: 1, times: colors.length,
            title: 'HP10回復するホロメンを選択',
          });
        }
      },
    },
  },
};
