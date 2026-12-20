# JSON Atlas

[English](../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md)

**見たい JSON の枝だけを開いて読めます。**

JSON Atlas は、ローカルの JSON、JSONL、NDJSON ファイルを閲覧・編集できる無料のオープンソースツールです。ネストされたデータを展開し、キーや値でフィールドを検索し、IDE ビューでソースを編集できます。解析、インデックス作成、検索はすべて端末内で行われ、ファイルの内容はアップロードされません。

[![Release](https://img.shields.io/github/v/release/The-cute-cat/json-atlas?label=release)](https://github.com/The-cute-cat/json-atlas/releases)
[![CI](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](../LICENSE)

[プロジェクトサイト](https://the-cute-cat.github.io/json-atlas/) · [ブラウザーで試す](https://the-cute-cat.github.io/json-atlas/app.html) · [デスクトップ版をダウンロード](https://github.com/The-cute-cat/json-atlas/releases) · [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) · [問題を報告](https://github.com/The-cute-cat/json-atlas/issues/new/choose)

![JSON Atlas のツリーキャンバスに表示したサンプルの API レスポンス](../assets/screenshots/hero.png)

**10 GB の JSONL に 100 万件のレコード。** Windows デスクトップ版での計測では、初回オープンでルートを **5.36 秒**で表示し、保存済みの索引を再利用した 2 回の再オープンでは **0.92–1.09 秒**でした。検証中も閲覧を続けられます。[1、5、10 GB のベンチマークを見る](performance.md)。

### なぜ作ったか

JSON ファイルを開いて 1 つのフィールドを探すとき、不要な枝が画面のほとんどを占めていることがよくありました。ネストが深いほど、見たい枝を追うのが難しくなります。そこで JSON Atlas を作り、見たい枝だけを 1 階層ずつ開いて、残りは折りたたんだままにできるようにしました。

## 機能

- **閲覧**：マインドマップ形式の展開、パンとズーム、長いフィールドはプレビュー表示して必要時に全文を読み込み、文字列内の JSON を仮想サブツリーとして展開。
- **検索**：大文字・小文字の区別、Unicode の単語単位、一般的な正規表現に対応し、選択ノードだけに範囲を限定可能。結果は双方向に移動できます。
- **大きなファイル**：枝はまとめて展開しページ単位で読み込みます。しきい値を超えるとバックグラウンドでディスク索引を作成してページを必要時に読み込み、スキャンや検索はキャンセルできます。
- **JSONL**：行区切りのレコードを、JSON 配列に変換せずにそのまま開けます。
- **編集**：ツリーのノード編集と IDE テキストビューが内容と元に戻す履歴を共有し、小さいファイルでは整形、保存、名前を付けて保存に対応。索引付きの大きなファイルは読み取り専用です。
- **モデル出力**：対象の JSON ファイルから推論したモデルを Java、Kotlin、TypeScript、C#、Python、Go、Rust 向けにプレビュー、コピー、保存できます。
- **整理**：フィールドを非表示にし、展開テンプレートを再利用し、ファイル切り替えやセッション復元時に展開済みの配列要素を保持します。
- **プライバシー**：ファイルの内容はアップロードされず、解析、インデックス作成、検索はローカルで実行されます。

### エディションの選択

| | Windows デスクトップ版 | ブラウザー版 |
| --- | --- | --- |
| 用途 | 日常的なローカルファイルの閲覧と編集 | インストール不要で試用。まずは小さいファイルから |
| ファイル処理 | しきい値を超えるとディスク索引を作成し、ページ単位で読み込み | しきい値以内はメモリで解析し、超えるファイルは開けません |
| 保存 | 元のファイルに書き戻すか、コピーとして保存 | 編集したコピーをダウンロード |
| 大ファイルの編集 | 索引モードは読み取り専用 | IDE には構造とテキストサイズの制限あり |

ブラウザー版は初回アクセス時にサイトのリソースを読み込みますが、ファイルの内容はブラウザー内で処理されます。単一 HTML 版は保存してオフラインで実行できますが、ブラウザーの制限がバックグラウンド処理に影響する場合があります。大きなファイルにはデスクトップ版を使ってください。初回の索引作成時間はデータと端末によって異なります。

## インストール

[Releases](https://github.com/The-cute-cat/json-atlas/releases) には安定版とプレリリース版があります。Windows 向けには中英バイリンガルの EXE インストーラーとポータブル ZIP、安定版には英語（`en-US`）と簡体字中国語（`zh-CN`）の個別 MSI インストーラーも用意されています。安定版の Windows ビルドは [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) でも MSIX として公開されており、ストア版は Microsoft Store 経由で更新され、アプリのバージョン（`0.5.0`）ではなくパッケージのバージョン（例：`1.5.0.0`）が表示されます。

初回起動時は、優先言語の一覧から最初に対応する言語を使います（英語と簡体字中国語、一致しない場合は英語）。**Settings → Appearance and view → Interface language** で変更し、デスクトップ版の再起動または Web 版の再読み込みで反映されます。

| エディション | 要件と導入方法 |
| --- | --- |
| Windows デスクトップ版 | Windows 10 / 11（64 ビット）と Microsoft Edge WebView2。[Releases](https://github.com/The-cute-cat/json-atlas/releases) から EXE / MSI インストーラーまたはポータブル版を入手。 |
| Microsoft Store | Windows 10 / 11（64 ビット）。[Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) から安定版をインストール。更新はストアが行うため、アプリ内の更新確認は GitHub Releases のみを対象とします。 |
| ブラウザー版 | [ブラウザー版](https://the-cute-cat.github.io/json-atlas/app.html)を開きます。単一 HTML 版はオフラインで動作し、保存は編集コピーのダウンロードになります。 |
| macOS プレビュー | Apple シリコンと macOS 15 以降。成功した[プレビューワークフロー](https://github.com/The-cute-cat/json-atlas/actions/workflows/macos-preview.yml)の実行から成果物をダウンロードします。公証されていないため、Gatekeeper にブロックされる場合があります。 |
| Linux デスクトップ版 | 安定版 0.6.0 から x86_64 を正式サポート。`.deb` は Ubuntu 24.04 / 26.04 LTS、Debian 12 / 13、Linux Mint 22.x 向け、`.rpm` は Fedora Workstation 44 / 45 向けです。Arch Linux と openSUSE Tumbleweed では AppImage を試せます。 |

デスクトップ版は GitHub Releases の安定版を毎日確認し、**Check for updates** を選ぶと結果の表示と自動確認の切り替えができるダイアログが開きます。安定版の更新に対応する Linux パッケージがある場合、**Download update** でブラウザーからインストーラーのダウンロードが開きます。現在のバージョンに上書きインストールするか、AppImage を置き換えてください。WebView2 ランタイムが不足していると表示された場合は、[Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download) から Evergreen Runtime をインストールしてください。

Windows のインストーラーは `.json`、`.jsonl`、`.ndjson`、`.jsonlines` を関連付けできます。EXE では選択可能で、MSI では登録されます。EXE から MSI に切り替える場合は先に EXE 版をアンインストールしてください。他のアプリが既定になっている場合は、Windows の *設定 → アプリ → 既定のアプリ* で JSON Atlas を選びます。MSI のアンインストールは確認なしで現在のユーザーのローカル設定、閲覧履歴、キャッシュを削除しますが、アップグレードでは保持されます。対象はアプリ専用のフォルダーのみで、他の Windows ユーザーのデータには影響しません。macOS ではアプリをゴミ箱に移動してアンインストールします。`~/Library/Application Support/io.hopecat.jsonatlas` と `~/Library/Caches/io.hopecat.jsonatlas` のユーザーデータが残る場合があります。

Linux では DEB を `sudo apt install ./package.deb`、RPM を `sudo dnf install ./package.rpm` でインストールします。プレリリースタグの付いたビルドはプレビュー版です。アンインストール前に索引キャッシュを削除するには、JSON Atlas を閉じてからデスクトップユーザーとして sudo なしで `json-atlas --clean-index-cache`（AppImage は `./YourFile.AppImage --clean-index-cache`）を実行します。ドキュメントと設定は保持されます。その後 `apt remove` または `dnf remove` でパッケージを削除してください。詳しくは [Linux のビルドと検証手順](../CONTRIBUTING.md#linux-x86_64-构建与验收)を参照してください。

安定版 0.6.0 から、**JSON Atlas Local** プラグインにより IDE を正式にサポートします。保存済みのローカル JSON および JSON Lines ファイルを 32 MiB まで読み取り専用のツリープレビューで表示できます。

| プラグイン | 要件 | 入手先 |
| --- | --- | --- |
| VS Code | デスクトップ版 VS Code 1.90 以降 | [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=The-cute-cat.json-atlas-local) · [VS Code ガイド](../extensions/vscode/README.md) |
| IntelliJ Platform | プラグイン 0.1.8 は 2026.2（ビルド `262`）以降と JCEF が必要 | [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37319-json-atlas-local) · [IntelliJ Platform ガイド](../extensions/intellij/README.md) |

### リリースのダウンロードを検証する

GitHub Releases で配布される Windows インストーラーとポータブル実行ファイルには Windows のコード署名がありません。そのため Windows が SmartScreen の警告を表示したり、発行元不明と表示したりすることがあります。GitHub Actions のビルド認証情報を含むリリースでは、[GitHub CLI](https://cli.github.com/) で検証できます。`downloaded-file` を元の添付ファイルのパスに置き換えてください（ZIP は展開前に検証してください）。

```sh
gh attestation verify "downloaded-file" --repo The-cute-cat/json-atlas
```

ビルド認証情報はビルドの由来とファイルの完全性を検証しますが、Windows は独自のコード署名チェックを行うため、検証に成功しても警告が表示されることがあります。[GitHub のビルド認証情報について](https://docs.github.com/en/actions/concepts/security/artifact-attestations)

## 使い方

1. ファイルをアプリにドロップするか Ctrl/⌘+O で開くか、関連付けられた JSON / JSONL ファイルをダブルクリックします。JSONL は 1 行 1 レコードとして直接開きます。
2. ノードの矢印をクリックして展開します。背景をドラッグするかスクロールして移動し、Ctrl/⌘ を押しながらスクロールするとズームします。小さいファイルはメモリで解析し、大きいファイルはページ単位で読み込みます。
3. Ctrl/⌘+F で高度な検索を開きます。開いているファイルはサイドバーで切り替えます。デスクトップ版では同名ファイルを完全なローカルパスで区別します。
4. Ctrl/⌘+N で空の JSON ドキュメントを作成します。オブジェクトや配列を選んで **+** をクリックすると子ノードや配列要素を追加できます。新しいドキュメントに適用された編集は下書きとして保存され、再起動後に復元できます。保存するか明示的に破棄すると下書きは消去されます。

キャンバス上で Ctrl/⌘+V を押すと、JSON や JSONL を一時ドキュメントとして開けます。アプリはその貼り付けイベントのテキストを直接使います。一時ドキュメントは未保存の状態で始まり、デスクトップ版の再起動復元の対象外です。最初の保存時に保存先を求めてファイル名を表示し、パスを関連付けます。キャンセルや保存失敗時は一時状態のままです。ブラウザー版はコピーのダウンロードのみ可能です。デスクトップ版はローカルのパスのみを受け付けるため、UNC 共有やネットワークドライブのファイルは先にローカルへコピーしてください。

## IDE ビュー

**Settings → Appearance and view → File view mode** で「単純な構造は自動的に IDE を使用」または「IDE を優先」を選択できます。既定はツリービューです。デスクトップ版とブラウザー版のどちらでも **View → IDE view** で現在のファイルの表示を切り替えられます。両ビューは内容、編集、検索結果を共有し、IDE での検索は該当行へ移動します。

自動モードは最大 2,000 個の値と 12 階層の構造に適用され、IDE を優先すると 10,000 個の値と 64 階層まで拡大されます。どちらも約 200 万文字と 20,000 行が上限で、超えるとツリーに戻ります。メモリのしきい値を超えたファイルやディスク索引済みのファイルは常にツリービューを使います。**Limit IDE for complex files** をオフにすると、しきい値以内の複雑なファイルを手動で IDE で開けます。

IDE はキー名の変更やフィールドの追加・削除を含め、ソーステキストを直接編集します。変更は作業コピーに留まり、**File → Save**（Ctrl/⌘+S）で書き戻すか **File → Save As**（Ctrl/⌘+Shift+S）でコピーを書き出します。下書き中は構文エラーが一時的に存在でき、ファイルを切り替えても残ります。ツリービューへの切り替えや保存の前に修正してください。両ビューは元に戻す・やり直しの履歴を共有し、通常のファイルではステップ数に制限はありません。大きなファイルのしきい値を超えると履歴は最大 50 ステップに制限され、スナップショットのサイズにより 10 ステップまで縮小することがあります。

**Edit → Format document** または Ctrl+Alt+L / ⌘+⌥+L で、2 スペースのインデントで整形します。JSONL はツリーの「最初のレコード」設定に関係なく 1 行 1 レコードになります。整形はドキュメント全体を検証し、エラーやコメント行を報告し、元に戻すこともできます。折りたたみ、ネストの深さに応じた括弧の色分け、構造ガイドが閲覧を助けます。折りたたみは表示のみに影響し、**Settings → Appearance and view → Keep IDE fold arrows visible** で折りたたみアイコンを常に表示するかを決められます。Ctrl/⌘ と `+` / `-` で IDE の文字サイズを変更し、Ctrl/⌘+0 でリセット、Ctrl/⌘ を押しながらスクロールでもズームできます。ズームは表示のみに影響します。

## キーボードショートカット

一般的な操作は [IDEA の Windows キーマップ](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html)と [macOS キーマップ](https://www.jetbrains.com/help/idea/reference-keymap-mac-default.html)に合わせています。その他のショートカットと右クリックメニューの項目は **Settings → Keyboard and menus** でカスタマイズできます。Ctrl または ⌘ はお使いのシステムに応じて表示されます。

| 操作 | Windows / Linux | macOS |
| --- | --- | --- |
| ファイルを開く / 新規空白ドキュメント | Ctrl+O / Ctrl+N | ⌘+O / ⌘+N |
| 保存 / 名前を付けて保存 | Ctrl+S / Ctrl+Shift+S | ⌘+S / ⌘+Shift+S |
| 元に戻す / やり直し | Ctrl+Z / Ctrl+Shift+Z（または Ctrl+Y） | ⌘+Z / ⌘+Shift+Z |
| 検索 / 次の一致 / 前の一致 | Ctrl+F、F3 / Shift+F3 | ⌘+F、⌘+G / ⌘+Shift+G |
| IDE ドキュメントを整形 | Ctrl+Alt+L | ⌘+⌥+L |
| ツリー / IDE ビューの切り替え | Ctrl+Alt+V または Ctrl+Shift+F6 | ⌘+⌥+V |
| ツリー編集モードの切り替え | Ctrl+Alt+E または Ctrl+Shift+E | ⌘+⌥+E |
| すべて展開 / すべて折りたたむ | Ctrl+Shift+テンキー + / − | ⌘+Shift+テンキー + / − |
| 設定 / バージョン情報 | Ctrl+Alt+S / F1 | ⌘+, / F1 |
| 現在のファイルを閉じる | Ctrl+F4 | ⌘+W |

展開と折りたたみはツリービューにのみ作用し、ページングと表示ノード数の制限に従います。通常の入力欄は独自のテキストの元に戻す操作とカーソル移動を維持し、ダイアログを開いているときや IME が変換中のときはドキュメントのショートカットを実行しません。

## ノードの編集

ツリーノードのカードを選択して Ctrl/⌘+C を押すと、右クリックの *Copy node content* と同じように内容をコピーします。オブジェクトと配列は整形された JSON、文字列は引用符なしのテキストになります。右クリックの *Copy path* はノードの完全な JSON パス（例：`$.records[0].metadata`）をコピーします。入力欄、IDE、既存のテキスト選択は通常のコピー動作を保ちます。

ノードの矢印をクリックすると 1 階層展開します。枝の縦線をダブルクリックすると親ノードへ移動します。**Settings → Tree reading** でこの動作を変更したり無効にしたりできます。右下のズーム率をクリックすると、キャンバスの中心を基準に 100% へ戻ります。

右クリックの **Temporarily hide node** で、現在のファイルのツリービューと検索からそのノードと子孫を非表示にします。Ctrl を押しながら右クリックメニューを開いて同じ項目を選ぶと、配列のインデックスを無視して一致するノードをすべて非表示にします。非表示にしたパスはキャンバス余白の右クリックメニューの **Manage hidden rules** から復元でき、一時的なルールはファイルを閉じると消去されます。**More → Template editor** ではファイルや配列要素をまたいで表示するフィールドを選べます。**Apply template** でルールを保存し、**Exit template editor** で変更を破棄します。テンプレートモードでは Ctrl/⌘+F の高度な検索を使え、目のアイコンで一致項目をまとめて非表示または表示できます。

右クリックの *Edit node…* で文字列、数値、真偽値、`null`、オブジェクト、配列を変更できます。文字列はプレーンテキストで、その他の型は有効な JSON が必要です。**Edit → Edit mode** を有効にするとカードをクリックして編集でき、**Edit → Undo changes** は共有の元に戻す履歴を使います。*Vim-style editing shortcuts* を有効にすると、キャンバス余白で `i` を押して編集モードに入り、Esc で抜けられます。新しいドキュメントはキャンバス上で直接構造編集できます。ディスク索引済みの大きなファイルと文字列から展開した仮想 JSON ノードは読み取り専用です。

変更は作業コピーに留まります。デスクトップ版では Ctrl/⌘+S または **File → Save** で元のファイルに書き戻します。ディスク上のファイルが変更されていた場合は保存を止め、再読み込みまたは名前を付けて保存を選べます。保存後も元に戻せます。未保存のファイルを閉じるときや終了時には確認を表示し、ブラウザー版は編集したコピーをダウンロードします。ツリーで編集した JSONL は有効なレコードのみを書き出し、コメント、空行、読み込み時にスキップした壊れた行は破棄されます。読み込み時にスキップした行がある場合は、直接保存しようとすると名前を付けて保存を使うよう案内します。開いているデスクトップのファイルが削除されると、メモリ上のコピーは未保存になり新しい場所へ保存できます。索引済みまたは読み込まれていないファイルは **File missing** と表示されます。

## データモデルの書き出し

設計モードのサイズ制限を満たす JSON ファイルで **More → Export data classes…** を開きます。言語（Java の POJO、Record、Lombok、TypeScript の型または Zod スキーマ、Python の Pydantic または dataclass、Kotlin、C#、Go、Rust）とルート型名を選び、生成されたコードをプレビュー、コピー、保存できます。オプションには enum と日付の候補検出があります。推論にはドキュメント全体を使い、長い出力のプレビューは先頭のみ表示される場合がありますが、コピーと書き出しには完全なコードが使われます。

## 検索

ツールバーにクイック検索ボックスがあります。Ctrl+F を押すか **View → Find…** を選ぶと高度な検索ポップオーバーが開き、左のハンドルをドラッグして移動し、ピンをクリックして位置を固定できます。位置と固定状態は記憶されます。`Aa` で大文字・小文字の区別、`ab` で単語単位、`.*` で正規表現を切り替えます。Enter / Shift+Enter、方向キー、F3 / Shift+F3 で結果を移動し、Esc または × でポップオーバーを閉じて結果を保持します。正規表現はグループ、文字クラス、繰り返し、アンカー、Unicode プロパティに対応し、先読み・後読みと後方参照には対応しません。エラーは検索バーの下に表示されます。

ツリーでノードをクリックしてから `≡` を有効にすると、そのノードと子孫だけを検索できます。ファイルを切り替えるか検索をクリアすると範囲は解除されます。非表示のフィールドは除外され、一致は最大 1,000 件まで表示されます。

`1e21` のような数値リテラルで検索すると、テキスト表記が異なっても同じ値の JSON 数値に一致します。正規表現検索と文字列の内容は引き続きテキストで一致します。

## 大きなファイルと既知の制限

**View → Settings… → Performance and memory → Large-file threshold** でしきい値を設定します（既定 64 MB）。デスクトップ版はそれを超えるファイルをディスクに索引付けし、再起動後に保存済みの索引を再利用できます。しきい値の選択肢、索引の再利用、メモリ設定については[大きなファイルのガイド](guides/large-files.md)（英語）を参照してください。

- **ページ単位の展開。** 索引付きの枝とメモリ上で 3,000 件を超える子を持つ枝は 1 ページあたり 1～1000 項目（既定 100）を表示し、**Performance and memory → Items per page** で変更できます。それ以外のメモリ上の枝は 1 ページで開きます。一括展開は表示ノードが約 5,000 件になると一時停止します。遠いノードを整理するか枝を折りたたんで続けてください。
- **遅延読み込み。** **Performance and memory → Large-file reading mode** で **Lazy loading** を選ぶと、大きなファイルを開いたときに最初の 1 ページだけ索引を作成します。**Index navigation** からスキャンの続行、ページの移動、完全な索引の作成ができます。遅延読み込み中は現在のページだけを検索します。
- **ディスク索引の自動整理。** **Performance and memory** で **Index idle days** または **Index disk budget (MiB)** を設定すると、使われていないディスク索引を自動で整理します（既定はオフ）。ファイルバー内のファイルの索引と使用中の索引は保持されます。
- **表示領域に応じた描画**：大きなメモリ上のツリーは画面外のノードのレイアウトと描画を遅らせ、索引付きのツリーは遠い葉のカードを同じサイズのプレースホルダーに置き換え、戻ってきたときや検索結果の選択時に復元します。
- 索引のページキャッシュには固定の予算があり、表示中のページを優先します。クエリを変更したりドキュメントを閉じたりするとバックグラウンド検索がキャンセルされます。
- 長いフィールドはプレビューを表示し、1 回の全文読み込みまたはコピーは 8 MiB までです（検索はこの制限の対象外）。
- 索引モードは最大 128 階層の JSON ネストと 64 KiB までのフィールド名に対応します。
- ブラウザー版はしきい値以内のファイルのみを開き、ファイル全体をメモリに読み込みます。

インストールや使い方について非公開での返信が必要な場合は [support@hopecat.dpdns.org](mailto:support@hopecat.dpdns.org) までご連絡ください。このアドレスは JSON Atlas のユーザーサポート用です。依頼のない宣伝、自動一斉送信、スパム、サポートと無関係なメッセージには返信しません。セキュリティの報告については[セキュリティポリシー](../SECURITY.md)を参照してください。

## Star 履歴

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## 開発とライセンス

ブラウザー版の開発は `npm ci` の後に `npm run dev` を実行します。デスクトップ版の開発は[コントリビューションガイド](../CONTRIBUTING.md)で前提条件を確認し、`npm run desktop:dev` を実行してください。公開ビルドは [Releases](https://github.com/The-cute-cat/json-atlas/releases)、変更履歴は[変更ログ](../CHANGELOG.md)を参照してください。JSON Atlas は [Apache-2.0](../LICENSE) ライセンスです。Copyright © 2026 The_cute_cat and contributors.
