/**
 * モーダル・ポップアップ・カード詳細インスペクタ・ホバープレビュー
 */

export function escapeText(s) {
  const d = document.createElement('div');
  d.textContent = s ?? '';
  return d.innerHTML;
}

// アーツ必要コスト（エール）と特攻のアイコン画像（カード一覧と同じ images/ を使用）。
// コストは日本語色（'赤'…'白'/'無色'）、特攻は {color:'紫', value:50} で来る。
const COST_ICON_IMG = {
  赤: 'images/TCG-ColorArtIcon-Red.png',
  青: 'images/TCG-ColorArtIcon-Blue.png',
  黄: 'images/TCG-ColorArtIcon-Yellow.png',
  緑: 'images/TCG-ColorArtIcon-Green.png',
  紫: 'images/TCG-ColorArtIcon-Purple.png',
  白: 'images/TCG-ColorArtIcon-White.png',
  無色: 'images/TCG-ColorArtIcon-Colorless.png',
};
const TOKKOU_ICON_IMG = {
  赤: 'images/tokkou_50_red.png',
  青: 'images/tokkou_50_blue.png',
  黄: 'images/tokkou_50_yellow.png',
  緑: 'images/tokkou_50_green.png',
  紫: 'images/tokkou_50_purple.png',
  白: 'images/tokkou_50_white.png',
};

/** 必要エール1個ぶんの表示（対応画像があれば画像、無ければ文字チップ） */
function costIconHtml(color) {
  const src = COST_ICON_IMG[color];
  return src
    ? `<img src="${src}" alt="${escapeText(color)}" class="cost-icon" style="height:18px;width:18px;object-fit:contain;vertical-align:middle;">`
    : `<span class="cost-chip">${escapeText(color)}</span>`;
}

/** 特攻1件ぶんの表示（+50 は対応画像、それ以外は文字） */
function tokkouIconHtml(t) {
  const src = t.value === 50 ? TOKKOU_ICON_IMG[t.color] : null;
  return src
    ? `<img src="${src}" alt="特攻:${escapeText(t.color)}+${t.value}" class="tokkou-icon" style="height:26px;object-fit:contain;vertical-align:middle;">`
    : `${escapeText(t.color)}+${t.value}`;
}

/** カード1枚の詳細HTML */
export function cardDetailHtml(card) {
  const rows = [];
  rows.push(`<div class="detail-type">${escapeText(card.rawType)}${card.color ? ` / ${escapeText(card.color)}` : ''}${card.limited ? ' / LIMITED' : ''}</div>`);
  if (card.bloomLevel) rows.push(`<div>Bloomレベル: ${escapeText(card.bloomLevel)}</div>`);
  if (card.hp != null) rows.push(`<div>HP: ${card.hp}</div>`);
  if (card.life != null) rows.push(`<div>ライフ: ${card.life}</div>`);
  if (card.batonTouch?.length) rows.push(`<div>バトンタッチ: ${escapeText(card.batonTouch.join(''))}</div>`);
  if (card.tags?.length) rows.push(`<div class="detail-tags">${card.tags.map((t) => `<span>${escapeText(t)}</span>`).join('')}</div>`);
  for (const kw of card.keywords || []) {
    rows.push(`<div class="detail-skill"><b>《${escapeText(kw.subtype)}》${escapeText(kw.name)}</b><br>${escapeText(kw.text)}</div>`);
  }
  for (const art of card.arts || []) {
    const cost = art.cost.length ? art.cost.map(costIconHtml).join(' ') : 'なし';
    rows.push(
      `<div class="detail-skill art">` +
      `<div class="art-head"><b>アーツ: ${escapeText(art.name)}</b>` +
      `<span class="art-dmg">${art.dmg}${art.dmgPlus ? '+' : ''}</span></div>` +
      `<div class="art-cost">コスト: ${cost}` +
      `${art.tokkou?.length ? `　特攻: ${art.tokkou.map(tokkouIconHtml).join(' ')}` : ''}</div>` +
      `${art.text ? `<div>${escapeText(art.text)}</div>` : ''}` +
      `</div>`
    );
  }
  // 推しステージスキル（常時能力）は推しスキルより上に表示する
  if (card.oshiStageText) {
    rows.push(`<div class="detail-skill"><b>推しステージスキル</b><br>${escapeText(card.oshiStageText)}</div>`);
  }
  for (const skill of card.oshiSkills || []) {
    rows.push(`<div class="detail-skill"><b>${skill.sp ? 'SP' : ''}推しスキル</b><br>${escapeText(skill.text)}</div>`);
  }
  if (card.supportText) {
    rows.push(`<div class="detail-skill"><b>サポート効果</b><br>${escapeText(card.supportText)}</div>`);
  }
  return rows.join('');
}

/** インスペクタ: スタック・付帯カードを画像+詳細で表示 */
export function showInspector({ title, sections, note }) {
  const modal = document.getElementById('inspector-modal');
  document.getElementById('inspector-title').textContent = title;
  const body = document.getElementById('inspector-body');
  body.innerHTML = '';
  if (note) {
    const n = document.createElement('div');
    n.className = 'inspector-note';
    n.textContent = note;
    body.appendChild(n);
  }
  for (const section of sections) {
    const h = document.createElement('div');
    h.className = 'inspector-section-label';
    h.textContent = section.label;
    body.appendChild(h);
    for (const card of section.cards) {
      const row = document.createElement('div');
      row.className = 'inspector-card';
      row.innerHTML = `
        <img src="${card.imageUrl || ''}" alt="${escapeText(card.name)}" loading="lazy">
        <div class="inspector-card-info">
          <div class="inspector-card-name">${escapeText(card.name)}</div>
          ${cardDetailHtml(card)}
        </div>`;
      body.appendChild(row);
    }
  }
  modal.classList.add('active');
}

/** アーカイブ一覧モーダル */
export function showArchive(player) {
  const modal = document.getElementById('inspector-modal');
  document.getElementById('inspector-title').textContent = `${player.name} のアーカイブ（${player.archive.length}枚）`;
  const body = document.getElementById('inspector-body');
  body.innerHTML = '';
  if (player.archive.length === 0) {
    body.innerHTML = '<div class="inspector-note">アーカイブは空です</div>';
  } else {
    const grid = document.createElement('div');
    grid.className = 'archive-grid';
    // 新しい順に表示
    [...player.archive].reverse().forEach((card) => {
      const c = document.createElement('div');
      c.className = 'archive-grid-card';
      c.innerHTML = `<img src="${card.imageUrl || ''}" alt="${escapeText(card.name)}" loading="lazy"><div>${escapeText(card.name)}</div>`;
      c.addEventListener('click', () => {
        showInspector({ title: card.name, sections: [{ label: 'アーカイブ', cards: [card] }] });
      });
      grid.appendChild(c);
    });
    body.appendChild(grid);
  }
  modal.classList.add('active');
}

/**
 * 小ポップアップ（例: アーツ選択・推しスキル選択）。
 * opt.run があればそれを実行、無ければ onApply(opt.id)
 */
export function showChooser(x, y, options, infoHtml = '', onApply = null) {
  const chooser = document.getElementById('chooser');
  chooser.innerHTML = '';
  if (infoHtml) {
    const info = document.createElement('div');
    info.className = 'chooser-info';
    info.innerHTML = infoHtml;
    chooser.appendChild(info);
  }
  for (const opt of options) {
    const btn = document.createElement('button');
    btn.textContent = opt.label;
    btn.addEventListener('click', () => {
      chooser.style.display = 'none';
      if (opt.run) opt.run();
      else onApply?.(opt.id);
    });
    chooser.appendChild(btn);
  }
  chooser.style.display = 'flex';
  chooser.style.left = `${Math.min(x, window.innerWidth - 340)}px`;
  chooser.style.top = `${Math.min(y, window.innerHeight - 40 * options.length - 20)}px`;
}

/** インスペクタ・ピーク復帰・chooser外クリック閉じを配線する */
export function setupModals() {
  // 選択モーダルの「盤面を確認」: モーダルを一時的に隠して場のカードを見られるようにする
  document.getElementById('choice-peek').addEventListener('click', () => {
    document.getElementById('choice-modal').classList.add('peek');
    document.getElementById('choice-restore').classList.add('show');
  });
  document.getElementById('choice-restore').addEventListener('click', () => {
    document.getElementById('choice-modal').classList.remove('peek');
    document.getElementById('choice-restore').classList.remove('show');
  });

  document.getElementById('inspector-close').addEventListener('click', () => {
    document.getElementById('inspector-modal').classList.remove('active');
  });
  document.getElementById('inspector-modal').addEventListener('click', (e) => {
    if (e.target.id === 'inspector-modal') e.currentTarget.classList.remove('active');
  });
  document.addEventListener('click', (e) => {
    const chooser = document.getElementById('chooser');
    if (chooser.style.display !== 'none' && !chooser.contains(e.target)) {
      chooser.style.display = 'none';
    }
  });
}

/** カードプレビュー（ホバー）を配線する */
export function setupPreview() {
  const preview = document.getElementById('card-preview');
  const img = preview.querySelector('img');
  const name = preview.querySelector('.preview-name');
  document.addEventListener('mouseover', (e) => {
    const card = e.target.closest('[data-preview]');
    if (card && card.dataset.preview) {
      img.src = card.dataset.preview;
      name.textContent = card.dataset.previewName || '';
      preview.style.display = 'block';
    }
  });
  document.addEventListener('mouseout', (e) => {
    if (e.target.closest('[data-preview]')) preview.style.display = 'none';
  });
}
