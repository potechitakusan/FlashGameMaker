# AIエージェント向け制作手順

## 設定、ビルド、確認

1. Node.js 22以上で `npm ci` を実行します。ゲームとデザインのIDは `npm run game -- catalog` でJSONとして取得できます。イラスト陣取りと編隊シューティングでは、画面テーマと敵セットを別々に選べます。[縦画面キャプチャ](themes.md)
2. `work/<id>/` に `game.json` と制作ファイルを用意します。`init` コマンドに作業フォルダ名、ゲームのID、基本画像、報酬画像を渡すと（報酬画像は段階順に10枚まで並べられます）、画像を `work/<id>/` に複製して既定設定の `game.json` を作ります。同じ名前の作業フォルダに `game.json` があるときは上書きせずに止まります。`images` の相対パスは `game.json` の場所が基準です。エージェントが開発者から受け取った画像を使う場合は、外部の画像生成サービスへ送る必要がありません。
3. 開発者と同意文を決めます（下の「同意文を決める」）。陣取りのときは、必要なら `automask` で範囲の下書きを作り、`mask` コマンドが出力するプレビュー画像を開発者に見せ、対象範囲を確認します。クイズのときは開発者と出題数を決め、AIエージェントがその5倍の問題を作ります。1回の配布に複数のゲームを入れるか、ステージごとに画像を変えるか、ステージを順番に開けるか自由に選べるようにするか、ステージごとに難易度を変えるかも開発者に確認します。[クイズ問題の作り方](#クイズ問題を作る)
4. ダウンロード版は `build` に `--offline` を付けて `download/game-<ゲームのid>.html` を生成し、そのHTMLをブラウザで直接開きます。Cloudflare版は `build` で `dist/` を生成し、`serve` で試遊します。両版に同じ `game.json` が使えます。報酬画像の縦横比が違うという注意が表示されたら、切り抜き後の構図を確認します。[配布と公開](distribution.md)

```sh
npm ci
npm run game -- catalog
npm run game -- init <id> <game> <基本画像> <報酬画像> [2段階目以降の報酬画像...]
npm run game -- automask work/<id>/game.json [背景を透過した切り抜き画像] [--game <ゲームのid>] [--stage <番号>]
npm run game -- mask work/<id>/game.json [--game <ゲームのid>] [--stage <番号>]
npm run game -- build work/<id>/game.json --offline
npm run game -- build work/<id>/game.json
npm run game -- serve work/<id>/dist
```

`init` を使わずに `game.json` を直接書いても構いません。`init` が作るのは、ゲーム1種類で1枚の絵が段階的に変わる形です。複数のゲームやステージごとの画像は `game.json` に直接書きます。上記の `<id>` は作業フォルダ名に置き換えます。

`automask` と `mask` は陣取りのときだけ実行します。`automask` は `game.json` の `settings.mask` を書き換え、続けてプレビュー画像を出力します。陣取りのステージが配布全体で1つなら、出力は `mask-preview.png` です。2つ以上あるときは全ステージを処理し、`mask-preview-<ゲームのid>-<ステージ番号>.png` をステージごとに出力します。`--game` と `--stage` で対象を絞れます。切り抜き画像から下書きを作るときは、対象のステージを1つに絞ります。

## `game.json` の最小例

```json
{
  "game": "shooter",
  "title": "星巡りの編隊",
  "theme": "ribbon",
  "enemyPack": "flat",
  "images": { "base": "base.webp", "reward": "reward.webp" }
}
```

| 項目 | 意味 |
| --- | --- |
| `game` | 下表のゲームIDを指定します。`game` か `games` のどちらか一方が必須です。 |
| `games` | 1回の配布に入れるシリーズの配列（1〜20件）。下の「1回の配布に複数のゲームを入れる」を参照。 |
| `title` | 表示するタイトル。省略するとゲーム種別の名前。`games` を使うときはトップページの見出しで、省略すると「ミニゲーム集」。 |
| `theme` | `tide`、`paper`、`ribbon`。既定値は `tide`。 |
| `baseColor` | 画面の背景、ボタン、盤面に使う基本色を `#RRGGBB` 形式で指定。省略時はテーマの配色。各シリーズで上書き可能。 |
| `enemyPack` | `tide`、`paper`、`ribbon`、`flat`。省略すると `theme` と同じID。イラスト陣取りと編隊シューティングで使用。 |
| `images` | 基本画像 `base` と、報酬画像 `reward`（1枚）または `rewards`（段階順の配列、1〜10枚）のファイルパス。1枚の絵が段階的に変わる形。PNG、JPEG、WebPを推奨。 |
| `stages` | ステージごとの画像と設定の配列（1〜10件）。`images` と `stages` はどちらか一方が必須。下の「ステージごとに画像と難易度を変える」を参照。 |
| `stageSelect` | `sequence`（既定）は前のステージをクリアすると次が開く。`free` は最初から全ステージを選べる。 |
| `settings` | ゲーム種別の設定。下の表を参照。 |
| `credits` | 開発者の素材やコードに関する表示。Cloudflare版では `dist/CREDITS.txt`、ダウンロード版ではHTML内のライセンス欄に収録。 |
| `author` | 作者名。文字列、または `{ "name": "…", "url": "https://…" }`。開始画面と結果画面に表示。 |
| `links` | `{ "label": "…", "url": "https://…" }` を4件まで。作品集やSNSへのリンクとして作者名の下に表示。 |
| `illustrationCopyright` | イラストの著作権表示。例は `"イラスト © 2026 活動名"`。開始・結果画面の画像の下と拡大画面に表示。開発者が指定した権利者名と文面を使う。 |
| `shareText` | クリア後に共有ボタンで送る文。省略すると「「タイトル」をクリアしました！」。 |
| `url` | 公開先のURL（配布のトップ）。指定するとリンクプレビュー画像を絶対URLで書き出す。 |
| `sound` | `false` で効果音とその切り替えボタンをなくす。既定は効果音あり。 |
| `consent` | 初回に表示する同意文。文字列、または `{ "text": "…", "button": "…" }`。既定の文は「ようこそ！」、ボタンは「同意してはじめる」。改行は `\n`。 |
| `allowSave` | `true` でクリア画面と取得済み画像ギャラリーに「画像を保存」を出す。既定は `false` で、画像の長押しメニューとドラッグも抑える。 |
| `linkPreview` | `false` でリンクプレビュー画像とアイコンを作らない。既定は `true`。 |
| `showGallery` | `true` でトップに「取得済み画像ギャラリー」を表示。既定は `false`。 |
| `galleryPosition` | ギャラリーボタンの位置。`top` でゲーム一覧の上、`bottom` で下。単体ゲームでは基本画像の上か開始ボタンの下。 |
| `showProgressBadges` | `true` で Cloudflare版のシリーズ選択カードに進捗バッジを表示。既定は `false`。 |
| `announcements` | `{ "title": "…", "date": "YYYY-MM-DD", "text": "…" }` の配列。1件以上あると「お知らせ」を表示。 |
| `announcementPosition` | 「お知らせ」ボタンの位置。`top` で上、`bottom` で下。ギャラリーと同じ位置なら、お知らせがギャラリーの直下に並びます。 |

| ゲーム | `settings` のキーと既定値 |
| --- | --- |
| `blocks` | `lines: 10`、`speedMs: 850`、`speedupMs: 35`、`revealFrom: "bottom"`（または `"top"`）。 |
| `territory` | `mask` は必須。`targetPercent: 70`、`lives: 3`、`hazards: 2`、`hazardSpeed: 3.2`。 |
| `shooter` | `lives: 5`、`waveSeconds: 24`、`midBossHp: 20`、`bossHp: 42`、`bulletSpeed: 112`、`autoFire: true`。 |
| `quiz` | `questions` または `questionSet` で出題元を指定。`count` は1プレイの出題数で既定は最大5問、`rate: 60`。`rate` の代わりに `minimumCorrect` を指定可能。 |
| `breaker` | `targetPercent: 80`、`lives: 3`、`ballSpeed: 250`、`toughRows: 2`、`paddleWidth: 78`、`paddleSide: "bottom"`。`paddleSide: "top"` でバーを上に置く。 |
| `jigsaw` | 基本画像と報酬画像で作成できます。4列×6段、7秒、タイムアウト5回のルールで動きます。 |
| `ripple-chain`、`jewel-pop`、`color-sort`、`rotate-tiles` | 波紋チェーン、ジュエルポップ、カラーソート、くるくるピース合わせ。基本画像と報酬画像を指定し、`settings.level` を1〜3から選べます（既定1）。 |
| `vowel-ja`、`vowel-en` | 内蔵辞書を使う文字打ち。`rounds` は1〜12（既定3）、`lives` は1〜9（既定3）。`timeLimitSec` は3〜60秒で、レベル1の既定は日本語7秒・英語10秒です。レベル2・3は日本語が一律10秒、英語は最低15秒で、それより長い指定は有効です。英語の `defaultOrder` は `aiueo`（既定）か `aeiou` です。 |
| `color-code`、`sum-tap`、`laser-mirror` | カラーコード、ぴったり合計タップ、レーザー反射パズル。基本画像と報酬画像を指定し、`settings.level` を1〜3から選べます（既定1）。 |

陣取りの `mask` は、画像の左上が `[0, 0]`、右下が `[1, 1]` のポリゴンです。例は `[[0.35,0.12],[0.66,0.12],[0.84,0.9],[0.18,0.9]]` です。実際のキャラクターに合わせて調整してください。クイズの `questions` は `text`、2〜4個の `choices`、正しい選択肢の位置 `answer` を持つ配列です。`answer` は先頭が `0` です。

落ちもの、陣取り、シューティング、クイズ、ブロック崩しは `settings.randomRule` で、プレイ開始時に1つのルールを抽選するかを指定できます。省略時は2ステージ目から有効です。シューティングとブロック崩しの `settings.highlightTiles` には、クリアまで保留する報酬タイルの番号を並べます。タイルは6列×8行で、左上が `0`、右上が `5`、右下が `47` です。

## 画面の基本色を変える

開発者は「シアン系」「マゼンタ系」などの希望をエージェントに伝えられます。エージェントは画像やテーマに合う色を選び、`"baseColor": "#009FB7"` のように設定します。開発者がカラーコードを指定した場合はその値を使います。テーマの形や書体は引き続き `theme` が決めます。「ゲームを準備しています…」の背景も、そのページの配色で表示します。

## クイズ問題を作る

1. 開発者とテーマと1プレイの出題数を決め、`settings.count` に出題数を明記します。
2. AIエージェントは原則としてクイズのシリーズごとに問題を作ります。1プレイの出題数の5倍の異なる問題を用意します。たとえば1プレイが5問なら25問です。各問に2〜4個の選択肢を作り、正解を1つに絞って `answer` に書きます。
3. 出題元が1つなら `settings.questions` に書けます。1シリーズで複数の問題セットを使う場合は、シリーズに `questionSets` を書き、`settings.questionSet` でセット名を参照します。複数ステージでセットを共用する場合は、その中で最大の出題数の5倍を用意します。
4. ビルド後にプレイと再挑戦を行い、未正解の問題が重複なしで出題され、並び替え後も正解が正しく判定されることを確認します。

各問題の `imageRegion: [x, y, 幅, 高さ]` は省略できます。指定した場合は、出発点の画像の一部を拡大して問題文と一緒に表示します。すべての値は画像の幅や高さに対する0〜1の割合です。例は `[0.25, 0.15, 0.35, 0.3]` です。画像に依存する問題は、その画像から始まるステージの問題集に含めます。

次の設定では1・2ステージ目が `forest` を共用し、3ステージ目は `sea` から出題します。各セットの問題は記法の例として1問ずつ載せています。

```json
{
  "game": "quiz",
  "questionSets": {
    "forest": [{ "text": "どんぐりがなるのは？", "choices": ["コナラ", "サクラ"], "answer": 0 }],
    "sea": [{ "text": "海にすむ哺乳類は？", "choices": ["イルカ", "マグロ"], "answer": 0 }]
  },
  "settings": { "questionSet": "forest", "count": 1 },
  "stages": [
    { "base": "a-base.webp", "reward": "a-reward.webp" },
    { "base": "b-base.webp", "reward": "b-reward.webp" },
    { "base": "c-base.webp", "reward": "c-reward.webp", "settings": { "questionSet": "sea" } }
  ]
}
```

`questionSets` の名前はそのシリーズ内で参照します。同じ `settings` に `questionSet` と `questions` を併記するとエラーです。ステージ側でいずれかを指定すると、シリーズ共通の出題元を差し替えます。同じシリーズ内で同じ内容と順番の問題集を使うステージは正答記録も共用します。

## 報酬を複数段階にする

```json
"images": { "base": "base.webp", "rewards": ["step1.webp", "step2.webp", "step3.webp"] }
```

1枚の絵が段階的に変わる形です。何段階にするかは開発者が決め、その枚数の画像を段階順に並べます。全部の画像で構図と縦横比を揃えます。縦横比が違う画像はビルドが中央で切り抜き、何枚目かを「注意:」で知らせます。[ステージの進み方](games.md#ステージと報酬)

## ステージごとに画像と難易度を変える

```json
{
  "game": "blocks",
  "title": "月灯りのピース",
  "stageSelect": "free",
  "settings": { "lines": 8 },
  "stages": [
    { "base": "a-base.webp", "reward": "a-reward.webp" },
    { "base": "b-base.webp", "reward": "b-reward.webp", "settings": { "lines": 12, "speedMs": 600 } },
    { "base": "c-base.webp", "reward": "c-reward.webp", "settings": { "lines": 16, "speedMs": 450 } }
  ]
}
```

`stages` には、ステージごとに基本画像 `base` と報酬画像 `reward` を書きます。ステージごとに別の絵を使えて、画像の縦横比もステージごとに決まります。`images` と `stages` は同時に使えません。

- **難易度**　ゲームの `settings` が全ステージの共通設定です。ステージの `settings` に書いたキーだけが、そのステージで共通設定を上書きします。難易度を変えないときはステージの `settings` を省きます。陣取りの `mask` は絵ごとに違うので、ステージごとに書きます（`automask` がステージごとに書き込みます）。
- **ステージの選び方**　`stageSelect` が `sequence`（既定）なら、プレイヤーは1ステージ目から順にクリアして次を開けます。`free` なら最初から好きなステージを選べます。
- **前の報酬から続ける**　2件目以降のステージは `base` を省けます。省いたステージは、前のステージの報酬画像を出発点にします。この形は `stageSelect` が `sequence` のときだけ使えます。前の報酬はクリアするまで開かないためです。
- **クイズ**　各ステージは、使う問題集からプレイごとに `count` 問を抽選します。ステージの `settings.questions` や `settings.questionSet` で出題元を差し替えられます。

## 1回の配布に複数のゲームを入れる

```json
{
  "title": "夜の温室コレクション",
  "theme": "tide",
  "url": "https://example.com/play/",
  "games": [
    {
      "game": "blocks",
      "title": "月灯りのピース",
      "stages": [
        { "base": "a-base.webp", "reward": "a-reward.webp" },
        { "base": "b-base.webp", "reward": "b-reward.webp" }
      ]
    },
    {
      "id": "border",
      "game": "territory",
      "title": "温室の境界線",
      "stageSelect": "free",
      "stages": [
        { "base": "c-base.webp", "reward": "c-reward.webp", "settings": { "mask": [[0.3, 0.1], [0.7, 0.1], [0.85, 0.95], [0.15, 0.95]] } }
      ]
    }
  ]
}
```

`games` には1〜20件のシリーズを並べます。同じゲーム種別のシリーズを5件並べることも、種類を組み合わせることもできます。シリーズごとに `game`、`title`、`images` か `stages`、`stageSelect`、`settings` を書けます。クイズでは `questionSets` もシリーズごとに指定します。`baseColor`、`enemyPack`、`illustrationCopyright`、`shareText` を配布全体に書くと、各シリーズの既定値になります。`theme`、`author`、`links`、`consent`、`allowSave`、`sound`、`linkPreview`、`url`、`credits` とトップ画面のオプションは配布全体で指定します。

- **ゲームの `id`**　直リンクのフォルダ名と進み具合の記録に使います。半角の英小文字、数字、ハイフンで24文字以内です。省略するとゲーム種別のIDです。同じ種類のゲームを2つ以上入れるときは、それぞれに別の `id` を付けます。`rewards`、`enemies`、`images` は使えません。公開後に `id` を変えると、そのゲームのURLが変わり、プレイヤーの進み具合も引き継がれません。
- **複数ゲームの入口**　Cloudflare版の `dist/index.html` は、各ゲームの絵、タイトル、ステージ数、クリアしたステージ数を並べます。ダウンロード版は `download/game-<id>.html` がゲームごとの入口です。
- **直リンク**　各ゲームは `dist/<id>/index.html` を持ちます。公開先が `https://example.com/play/` なら、`https://example.com/play/border/` がそのゲームへの直リンクです。直リンクで開いたプレイヤーにも、初回は同意文を表示します。開始画面と結果画面の「ゲーム選択へ」でトップページに戻れます。
- **Cloudflare版の `game` を使う形**　`game` を使う配布のトップはゲームの開始画面です。`games` に1件だけ書いた配布は、トップページとゲームのページに分かれます。

## トップ画面のオプション

- `showGallery: true` で「取得済み画像ギャラリー」を表示します。クリアしたステージの報酬画像を一覧から拡大できます。ダウンロード版は開いているHTMLのシリーズの報酬を表示します。
- `showProgressBadges: true` でシリーズ選択カードの右上に進捗を表示します。クリア数が0なら `New`、途中なら未クリアのステージ数、全クリアならバッジを非表示にします。1シリーズでカードを表示する場合も `games` を使います。
- `announcements` に複数のお知らせを指定できます。`title` は32文字以内、`date` は実在する掲載日を `YYYY-MM-DD` で指定します。最新の掲載日が上に来ます。同じ掲載日のお知らせは設定順です。`text` で改行 `\n`、HTTP・HTTPSのURL、`[表示名](URL)` のリンクを使えます。
- `game.json` の最上位で `galleryPosition` と `announcementPosition` を個別に指定できます。両方が `top` なら「ギャラリー → お知らせ → ゲーム一覧」、両方が `bottom` なら「ゲーム一覧 → ギャラリー → お知らせ」の順です。位置を省略したボタンはゲーム一覧では上、単体ゲームの開始画面（ダウンロード版を含む）では下に表示します。

```json
"showGallery": true,
"galleryPosition": "top",
"announcementPosition": "top",
"announcements": [
  { "title": "新シリーズを追加しました", "date": "2026-11-30", "text": "冬のジグソーを公開しました。\n[作品集](https://example.com/gallery)" }
]
```

ギャラリーとお知らせは同意後のトップに表示します。Cloudflare版で `game` を使う場合とダウンロード版では、ゲームの開始画面から開けます。

## 同意文を決める

配布用ゲームは、初めて開いたプレイヤーに同意文を見せます。同意ボタンを押すとゲームが開きます。Cloudflare版の同意記録はCookieに1年間残り、ダウンロード版はブラウザのローカルストレージに記録します。

トップとステージ選択（各ゲームの開始画面）の右下にある「同意文の再表示」を押すと、同意記録を削除して同意画面に戻ります。再同意すると保存済みのステージから遊べます。

同意文に `https://example.com/terms` と書くと、URLがそのままリンクになります。`[利用規約](https://example.com/terms)` と書くと、「利用規約」をクリックできます。`http://` と `https://` のリンクは別のタブで開きます。

Cloudflare版では、公開先のホスト名と同意文の組み合わせごとに1つの記録を使います。複数のゲームを同じホスト名と同意文で公開した場合、どのページで同意しても全部のゲームに通用します。同意文を変えて公開し直すと、全員にもう一度尋ねます。

`localhost` やIPアドレスでCloudflare版を試遊するときは、配布IDを同意の記録に含めます。IDは `dist/game.json` の `id` で、`dist/` を残して再ビルドすると同じIDを使います。ダウンロード版の記録の保持はブラウザに依存します。

エージェントは `game.json` を作るときに、画像の内容と配布先を踏まえて同意文の案を開発者に示し、開発者が決めた文を `consent` に入れます。指定がなければ「ようこそ！」です。提案の例は次のとおりです。

- 性的な表現や暴力的な表現を含む場合は、「18歳以上です」などの年齢の確認。あわせて `linkPreview: false` を提案し、SNSのカードやアイコンに絵が出ないようにする。
- 点滅や強い光、音が出ること。公共の場で開くプレイヤーへの注意。
- 画像の転載、再配布、学習利用などについて開発者が求める条件。
- 二次創作や生成画像であることの明示、問い合わせ先。

同意文は画面上の確認です。`images/` の基本画像などのファイルは、URLを直接指定すれば同意なしで取得できます。年齢制限が必要な内容では、公開先のサービスの規約と、開発者に適用される法令の確認を開発者に勧めます。エージェントは法的な助言の代わりにはならないことも伝えます。

## 作者表示、共有、リンクプレビュー

`author` と `links` のURLは `http://` か `https://` で始まるものだけを受け付けます。共有ボタンは端末の共有機能を使い、共有機能のないブラウザではHTTPSで開いたときにリンクをコピーします。どちらも使えない環境ではボタンを表示しません。

ビルドは各ゲームの1ステージ目の基本画像から、`card.jpg`（1200×630、リンクプレビュー用）、`icon.png`（ホーム画面とタブのアイコン）、`images/<id>-ambient.webp`（背景の色味に使う小さなぼかし画像）、`images/<id>-thumb.webp`（トップページの一覧に使う小さな画像）を作ります。`card.jpg` と `icon.png` は画像の中で目を引く部分を中心に切り抜きます。複数のゲームを入れた配布では、トップページと各ゲームのページがそれぞれ `card.jpg` を持ち、トップページとアイコンには最初のゲームの絵を使います。X などのSNSは絶対URLの画像を必要とするため、カード表示を使うときは `url` に公開先を指定して再ビルドします。どれも基本画像だけから作り、報酬画像は使いません。`linkPreview: false` のときは `card.jpg` と `icon.png` を作らず、ページにもプレビュー画像の指定を書きません。

`allowSave` が `false` でも、表示された画像の保存を完全に防ぐことはできません。スクリーンショットやブラウザの開発者機能で取り出せます。

## 画像生成を依頼されたとき

`work/<id>/image.json` を作り、選ばれたサービスに対応するコマンドを使います。既存の出力を残すため、出力ファイルは新しい名前にします。NovelAI は `/ai/generate-image` が対応するモデルを指定してください。サービスのモデルに応じた設定は `parameters` に追加できます。[NovelAI Image Generation API](https://image.novelai.net/docs/index.html)・[PixAI API](https://platform.pixai.art/en/docs/quick-start)

APIキーは Cloudflare の認証情報と同じ手順で受け取ります。開発者が `Sample.env.txt` の該当する行に値を書き、エージェントが `npm run game -- env` で `.env` に移します。[認証情報の渡し方](distribution.md#開発者からエージェントへ渡す情報)

| サービス | `Sample.env.txt` の項目 | `image.json` の項目 |
| --- | --- | --- |
| `novelai` | `NOVELAI_API_TOKEN` | `prompt`、`model`、任意の `parameters`（幅、高さ、シードなど）。 |
| `pixai` | `PIXAI_API_KEY` | `prompt`、`modelVersionId`、任意の `parameters`（縦横比など）。 |

```sh
npm run game -- generate novelai work/<id>/image.json work/<id>/base.webp
npm run game -- generate pixai work/<id>/image.json work/<id>/base.webp
```

基本画像と報酬画像を生成・取得したら構図を見比べ、必要に応じてエージェントが画像の位置やトリミングを揃えます。
