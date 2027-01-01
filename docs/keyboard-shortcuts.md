# キーボードショートカット一覧

## Clea 実装済みショートカット

### 起動

| アクション | Clea | 備考 |
|------------|------|------|
| Clea を呼び出す / 隠す | `Control + Option + C` | ほかのアプリの操作中でも使える。キーは「起動の設定」で変更できる |
| 起動の設定を開く | `Cmd/Ctrl + ,` | ショートカットの変更・無効化、ログイン時の起動 |
| ショートカット一覧を開く | `Cmd/Ctrl + /` | |

ショートカットが有効な間は、ウインドウを閉じても Clea はメニューバーで待機します。終了するには `Cmd + Q` を押すか、メニューバーから終了します。

### ファイル操作

| アクション | Clea | Google SpreadSheet | Excel |
|------------|------------------|-------------------|-------|
| 保存 | `Cmd/Ctrl + S` | `Cmd/Ctrl + S` | `Cmd/Ctrl + S` |
| 名前を付けて保存 | `Cmd/Ctrl + Shift + S` | `Cmd/Ctrl + Shift + S` | `Cmd/Ctrl + Shift + S` |
| ファイルを開く | `Cmd/Ctrl + O` | `Cmd/Ctrl + O` | `Cmd/Ctrl + O` |
| 新規ファイル | `Cmd/Ctrl + N` | `Cmd/Ctrl + N` | `Cmd/Ctrl + N` |

### 編集操作

| アクション | Clea | Google SpreadSheet | Excel |
|------------|------------------|-------------------|-------|
| コピー | `Cmd/Ctrl + C` | `Cmd/Ctrl + C` | `Cmd/Ctrl + C` |
| カット | `Cmd/Ctrl + X` | `Cmd/Ctrl + X` | `Cmd/Ctrl + X` |
| ペースト（行・列を自動拡張） | `Cmd/Ctrl + V` | `Cmd/Ctrl + V` | `Cmd/Ctrl + V` |
| 下方向にフィル | `Cmd/Ctrl + D` | `Cmd/Ctrl + D` | `Cmd/Ctrl + D` |
| フィルハンドルのドラッグ（値のコピー・連番） | 選択右下をドラッグ | 対応 | 対応 |
| 元に戻す | `Cmd/Ctrl + Z` | `Cmd/Ctrl + Z` | `Cmd/Ctrl + Z` |
| やり直し | `Cmd/Ctrl + Shift + Z` | `Cmd/Ctrl + Y` または `Cmd/Ctrl + Shift + Z` | `Cmd/Ctrl + Y` |
| 内容を削除 | `Delete` / `Backspace` | `Delete` / `Backspace` | `Delete` / `Backspace` |
| 全選択 | `Cmd/Ctrl + A` | `Cmd/Ctrl + A` | `Cmd/Ctrl + A` |
| 操作履歴から復帰 | ツールバーの履歴ボタンから任意地点へ | （なし） | （なし） |

### セル操作・ナビゲーション

| アクション | Clea | Google SpreadSheet | Excel |
|------------|------------------|-------------------|-------|
| セル編集を開始 | `Enter` / `F2` | `Enter` / `F2` | `F2` |
| 文字入力で編集開始（内容を置換） | 印字可能文字 | 印字可能文字 | 印字可能文字 |
| セル編集を確定（次の行へ） | `Enter` | `Enter` | `Enter` |
| セル編集を確定（前の行へ） | `Shift + Enter` | `Shift + Enter` | `Shift + Enter` |
| セル編集を確定（次の列へ） | `Tab` | `Tab` | `Tab` |
| セル編集を確定（前の列へ） | `Shift + Tab` | `Shift + Tab` | `Shift + Tab` |
| セルの中で改行 | `Option/Alt + Enter` | `Cmd/Ctrl + Enter` | `Option/Alt + Enter` |
| セル編集をキャンセル | `Escape` | `Escape` | `Escape` |
| セル移動（上） | `↑` | `↑` | `↑` |
| セル移動（下） | `↓` | `↓` | `↓` |
| セル移動（左） | `←` | `←` | `←` |
| セル移動（右） | `→` | `→` | `→` |
| 行頭 / 行末へ移動 | `Home` / `End` | `Fn+←` / `Fn+→` | `Home` / `End` |
| 先頭セル / 最終セルへ移動 | `Cmd/Ctrl + Home` / `End` | 対応 | `Ctrl + Home` / `End` |
| 1ページ上 / 下へ移動 | `PageUp` / `PageDown` | `PageUp` / `PageDown` | `PageUp` / `PageDown` |
| 範囲選択拡張（上） | `Shift + ↑` | `Shift + ↑` | `Shift + ↑` |
| 範囲選択拡張（下） | `Shift + ↓` | `Shift + ↓` | `Shift + ↓` |
| 範囲選択拡張（左） | `Shift + ←` | `Shift + ←` | `Shift + ←` |
| 範囲選択拡張（右） | `Shift + →` | `Shift + →` | `Shift + →` |
| 最初の行へ移動 | `Cmd/Ctrl + ↑` | `Cmd/Ctrl + ↑` | `Cmd/Ctrl + ↑` |
| 最後の行へ移動 | `Cmd/Ctrl + ↓` | `Cmd/Ctrl + ↓` | `Cmd/Ctrl + ↓` |
| 最初の列へ移動 | `Cmd/Ctrl + ←` | `Cmd/Ctrl + ←` | `Cmd/Ctrl + ←` |
| 最後の列へ移動 | `Cmd/Ctrl + →` | `Cmd/Ctrl + →` | `Cmd/Ctrl + →` |

### 行操作

| アクション | Clea | Google SpreadSheet | Excel |
|------------|------------------|-------------------|-------|
| 行を挿入 | `Cmd/Ctrl + Shift + I` | `Cmd/Ctrl + Shift + +` | `Cmd/Ctrl + Shift + +` |
| 行を削除 | `Cmd/Ctrl + -`（行選択時）/ コンテキストメニュー | `Cmd/Ctrl + -` | `Cmd/Ctrl + -` |
| 複数行を選択して削除 | 行ヘッダを `Shift + クリック` → `Cmd/Ctrl + -` | 対応 | 対応 |
| 複数行をまとめて挿入 | 複数行選択 → 右クリック「N行挿入」 | 対応 | 対応 |
| 行を複製 | （コンテキストメニュー） | （なし） | （なし） |

### 列操作

| アクション | Clea | Google SpreadSheet | Excel |
|------------|------------------|-------------------|-------|
| 列を追加 | （コンテキストメニュー） | `Cmd/Ctrl + Shift + +` | `Cmd/Ctrl + Shift + +` |
| 列を削除 | `Cmd/Ctrl + -`（列選択時）/ 列メニュー | `Cmd/Ctrl + -` | `Cmd/Ctrl + -` |
| 複数列を選択して削除 | 列ヘッダを `Shift + クリック` → `Cmd/Ctrl + -` | 対応 | 対応 |
| 複数列をまとめて挿入 | 複数列選択 → 列メニュー「N列追加」 | 対応 | 対応 |
| 列幅を内容に合わせる | 列の境界をダブルクリック / 列メニュー | 対応 | 対応 |
| 列名を変更 | 列ヘッダをダブルクリック / 列メニュー | （ダブルクリック） | （ダブルクリック） |

### 検索・置換

| アクション | Clea | Google SpreadSheet | Excel |
|------------|------------------|-------------------|-------|
| 検索 | `Cmd/Ctrl + F` | `Cmd/Ctrl + F` | `Cmd/Ctrl + F` |
| 置換 | `Cmd/Ctrl + R` | `Cmd/Ctrl + H` | `Cmd/Ctrl + H` |
| 次の検索結果 | `Enter`（検索中） | `Enter`（検索中） | `Enter`（検索中） |
| 前の検索結果 | `Shift + Enter`（検索中） | `Shift + Enter`（検索中） | `Shift + Enter`（検索中） |
| 検索を閉じる | `Escape`（検索中） | `Escape`（検索中） | `Escape`（検索中） |

### その他

| アクション | Clea | Google SpreadSheet | Excel |
|------------|------------------|-------------------|-------|
| セルをダブルクリックで編集 | 対応 | 対応 | 対応 |
| 範囲選択（Shift+クリック） | 対応 | 対応 | 対応 |
| 行選択（ヘッダークリック） | 対応 | 対応 | 対応 |
| 列選択（ヘッダークリック） | 対応 | 対応 | 対応 |
| 複数行選択（Shift+ヘッダークリック） | 対応 | 対応 | 対応 |
| 複数列選択（Shift+ヘッダークリック） | 対応 | 対応 | 対応 |
| セルの右クリックメニュー（挿入/削除/クリア等） | 対応 | 対応 | 対応 |
| フィルハンドル（ドラッグでフィル） | 対応 | 対応 | 対応 |
| 操作履歴パネル（任意地点へ復帰） | 対応（ツールバーの履歴ボタン） | （バージョン履歴のみ） | （なし） |

## 未実装の機能（将来実装予定）

以下のショートカットは、Google SpreadSheetやExcelで利用可能ですが、現在Cleaでは未実装です：

- セルの書式設定（`Cmd/Ctrl + 1`）
- 太字（`Cmd/Ctrl + B`）
- 斜体（`Cmd/Ctrl + I`）
- 下線（`Cmd/Ctrl + U`）
- セルの結合
- コメント機能
- 数式入力（`=`キー）
- 日付や曜日の系列オートフィル（連番の数値には対応済み）
- 右方向フィル（`Cmd/Ctrl + R`）※ 現在 `Cmd/Ctrl + R` は置換に割当。フィルはフィルハンドルの横ドラッグで対応
- 非連続選択（`Cmd/Ctrl + クリック`での複数範囲選択）
- 行/列の非表示

## 注意事項

- Macでは `Cmd` キー、Windows/Linuxでは `Ctrl` キーを使用します
- Cleaは、Mac向けに最適化されているため、主に `Cmd` キーでの操作を想定しています
- 一部の機能はコンテキストメニュー（右クリック）からもアクセス可能です

