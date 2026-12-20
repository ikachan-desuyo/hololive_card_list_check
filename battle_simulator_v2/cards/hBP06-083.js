/** ラムダック (hBP06-083) 黄・1st */
import { hasBloomLevel, nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-083',
  ai: { roleTags: ['recycle', 'ramp'], synergyWith: { names: ['角巻わため', '大空スバル'] }, collabValue: ({ engine, player }) => (player.hand.some((c) => c.kind === 'holomen' && engine._nameIs(c, '大空スバル')) && player.archive.some((c) => engine._nameIs(c, '角巻わため') || engine._nameIs(c, '大空スバル')) ? 20 : 0), },
  collabEffect: {
    name: 'おしまいのあじまり',
    *run(ctx) {
      if (!ctx.hasCards('hand', { kind: 'holomen', name: '大空スバル' })) return;
      if (!(yield ctx.confirm('手札の〈大空スバル〉1枚を公開してデッキの下に戻し、アーカイブから〈角巻わため〉か〈大空スバル〉1枚を手札に戻しますか？'))) return;
      const ret = yield* ctx.returnCardsToDeck({
        from: 'hand',
        match: { kind: 'holomen', name: '大空スバル' },
        count: 1,
        dest: 'bottom',
        order: false,
        reveal: true,
        title: 'デッキの下に戻す〈大空スバル〉を選択',
      });
      if (ret.length === 0) return;
      yield* ctx.recoverArchiveToHand({
        match: { name: ['角巻わため', '大空スバル'] },
        count: 1,
        title: '手札に戻す〈角巻わため〉/〈大空スバル〉を選択',
      });
    },
  },
  artsCostReduceAura(src, target, engine) {
    if (src !== target || engine._zoneOf(src) !== 'collab') return [];
    const p = engine.state.players.find((pl) => engine._stageHolomems(pl).includes(src));
    if (!p) return [];
    if (p.center && nameIs(engine, p.center.stack[0], '角巻わため') && hasBloomLevel(engine, p.center, '2nd')) {
      return [{ color: '黄', amount: 3 }];
    }
    return (nameIs(engine, p.oshi, '角巻わため') || nameIs(engine, p.oshi, '大空スバル'))
      ? [{ color: '黄', amount: 1 }]
      : [];
  },
  arts: { 'I am スバル＆わため！ Yeah！！': {} },
};
