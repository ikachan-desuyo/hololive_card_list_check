/** ルーナイト (hBP03-105) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';
import { replaceSingleAttachArchiveGen } from '../core/rules/check-timing.js';

export default {
  number: 'hBP03-105',
  ai: { roleTags: ['wall'], synergyWith: { names: ['姫森ルーナ'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '姫森ルーナ'),
    unlimited: true,
  },
  onDamageReceivedReact: {
    title: 'ルーナイトをアーカイブして受けるダメージ-30？',
    yesLabel: 'アーカイブする（-30）',
    reducesDamage: true,
    canUse(engine, info) {
      return engine.state.turnPlayer !== info.defIdx && info.dmg > 0;
    },
    *run(ctx, info) {
      const t = info.target;
      const att = info.attachedCard;
      const p = ctx.engine.state.players[info.defIdx];
      const zone = ctx.engine._zoneOf(t);
      const bi = zone === 'back' ? p.back.indexOf(t) : 0;
      const pos = { zone, index: bi >= 0 ? bi : 0 };
      // Q520: 〈姫森ルーナ〉(hBP06-030)のギフトでアーカイブのかわりにバックへ付け替え可能
      const replaced = yield* replaceSingleAttachArchiveGen(ctx.engine, p, t, pos, att);
      if (!replaced) {
        const i = t.attachments.indexOf(att);
        if (i !== -1) {
          t.attachments.splice(i, 1);
          p.archive.push(att);
          ctx.log(`${t.stack[0].name}: ルーナイトをアーカイブ → 受けるダメージ-30`);
        }
      } else {
        ctx.log(`${t.stack[0].name}: ルーナイトを付け替えて受けるダメージ-30`);
      }
      return Math.max(0, info.dmg - 30);
    },
    apply(engine, info) {
      const t = info.target;
      const i = t.attachments.indexOf(info.attachedCard);
      if (i !== -1) {
        t.attachments.splice(i, 1);
        engine.state.players[info.defIdx].archive.push(info.attachedCard);
        engine.log(`${t.stack[0].name}: ルーナイトをアーカイブ → 受けるダメージ-30`);
      }
      return Math.max(0, info.dmg - 30);
    },
  },
};
