# Card Collector Cron Job

ホロライブTCG公式サイトからカード情報を収集する cron ジョブです。

## 機能

- カード情報の自動クロール（全ページ走査）
- カードデータ（基本情報・バトンタッチ色配列・スキルなど）の解析
- 既存 `data/card_data.json` の読み込みと上書きマージ保存（1ページごとに進捗保存）

## ディレクトリ構成

```
card_collector/
├── src/                    # ソースコードディレクトリ
│   ├── __main__.py        # エントリポイント
│   ├── collectors/        # クローラー関連コード
│   ├── parsers/           # パーサー関連コード
│   ├── models/            # データモデル・色/アイコンマッピング
│   └── utils/             # ロガー設定
├── data/                   # 収集データ保存ディレクトリ (card_data.json)
├── logs/                   # 実行時ログ出力ディレクトリ (card_collector.log)
└── requirements.txt        # 依存関係の設定 (requests, beautifulsoup4)
```

## 実行方法

`card_list_update/cron_jobs/card_collector` ディレクトリをカレントにして実行します（相対パスで `data/` と `logs/` を参照するため）。

1. 依存関係をインストール:
```bash
cd card_list_update/cron_jobs/card_collector
pip install -r requirements.txt
```

2. プログラムを実行:
```bash
python -m src
```

## 出力と本体への反映

- カードデータは `data/card_data.json` に保存されます
- 実行ログは `logs/card_collector.log` に保存されます
- **Webツール本体・バトルシミュレーターへの反映**: 収集完了後、`data/card_data.json` をリポジトリルートの `json_file/card_data.json` にコピーして反映してください（バージョンアップ時は合わせて `sw-version.js` と `sw.js` を更新）。

## デッキ画像認識用フィンガープリント辞書の更新

`json_file/card_data.json` を更新した後は、リポジトリルートで特徴量辞書 `json_file/card_fingerprints.json` を差分更新してください（追加依存: `Pillow`）。

```bash
pip install pillow
# 差分更新（既存IDはスキップし、新規カードのみ画像取得・特徴量計算）
python card_list_update/build_card_fingerprints.py

# 全件再構築（特徴量仕様変更時など。キャッシュを再利用する場合はそのまま実行）
python card_list_update/build_card_fingerprints.py --rebuild

# ディスクキャッシュを使わずメモリ上のみで処理する場合
python card_list_update/build_card_fingerprints.py --no-cache
```

- ダウンロードした生PNG画像は `card_list_update/.cache/card_images/` にキャッシュされます（`.gitignore` 対象のためコミットしないでください）。
- 出力された `json_file/card_fingerprints.json` をコミット・配信することで、デッキ画像認識エンジン（`js/deck_image_recognizer.js`）が新カードにも対応します。
