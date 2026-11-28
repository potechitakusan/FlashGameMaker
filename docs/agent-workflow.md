# AIエージェント向け制作手順

## 設定、ビルド、確認

1. Node.js 22以上で `npm ci` を実行します。ゲームとデザインのIDは `npm run game -- catalog` でJSONとして取得できます。画面テーマとシューティングの敵セットは、[縦画面キャプチャ](themes.md) を見せながら別々に選べます。
2. `work/<id>/` に `game.json` と制作ファイルを用意します。`init` コマンドに作業フォルダ名、ゲームのID、基本画像、報酬画像を渡すと（報酬画像は段階順に8枚まで並べられます）、画像を `work/<id>/` に複製して既定設定の `game.json` を作ります。同じ名前の作業フォルダに `game.json` があるときは上書きせずに止まります。`images` の相対パスは `game.json` の場所が基準です。エージェントが開発者から受け取った画像を使う場合は、外部の画像生成サービスへ送る必要がありません。
3. 開発者と同意文を決めます（下の「同意文を決める」）。陣取りのときは、必要なら `automask` で範囲の下書きを作り、`mask` コマンドが出力する `mask-preview.png` を開発者に見せ、対象範囲を確認します。クイズのときは開発者と問題、選択肢、正解を作ります。
4. `build` で同じフォルダの `dist/` に配布物を生成し、報酬画像の縦横比が基本画像と違うときは「注意:」で始まる行を表示するので、切り抜き後の構図を開発者と確認します。続いて`serve` でプレビューを開きます。スマートフォンの縦画面で試遊し、クリアと再挑戦も確認します。ネットワーク経由の試遊と公開手順は [配布と公開](distribution.md) を参照してください。

```sh
npm ci
npm run game -- catalog
npm run game -- init <id> <game> <基本画像> <報酬画像> [2段階目以降の報酬画像...]
npm run game -- automask work/<id>/game.json [背景を透過した切り抜き画像]
npm run game -- mask work/<id>/game.json
npm run game -- build work/<id>/game.json
npm run game -- serve work/<id>/dist
```

`init` を使わずに `game.json` を直接書いても構いません。`automask` と `mask` は陣取りのときだけ実行します。`automask` は `game.json` の `settings.mask` を書き換え、続けて `mask-preview.png` を出力します。上記の `<id>` は作業フォルダ名に置き換えます。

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
| `game` | `blocks`、`territory`、`shooter`、`quiz`、`breaker`。必須。 |
| `title` | 表示するタイトル。省略するとゲーム種別の名前。 |
| `theme` | `tide`、`paper`、`ribbon`。既定値は `tide`。 |
| `enemyPack` | `tide`、`paper`、`ribbon`、`flat`。省略すると `theme` と同じID。シューティングで使用。 |
| `images` | 基本画像 `base` と、報酬画像 `reward`（1枚）または `rewards`（段階順の配列、1〜8枚）のファイルパス。必須。`reward` と `rewards` はどちらか一方。PNG、JPEG、WebPを推奨。 |
| `settings` | ゲーム種別の設定。下の表を参照。 |
| `credits` | 開発者の素材やコードに関する表示。指定した文字列は `dist/CREDITS.txt` に収録。 |
| `author` | 作者名。文字列、または `{ "name": "…", "url": "https://…" }`。開始画面と結果画面に表示。 |
| `links` | `{ "label": "…", "url": "https://…" }` を4件まで。作品集やSNSへのリンクとして作者名の下に表示。 |
| `shareText` | クリア後に共有ボタンで送る文。省略すると「「タイトル」をクリアしました！」。 |
| `url` | 公開先のURL。指定するとリンクプレビュー画像を絶対URLで書き出す。 |
| `sound` | `false` で効果音とその切り替えボタンをなくす。既定は効果音あり。 |
| `consent` | 初回に表示する同意文。文字列、または `{ "text": "…", "button": "…" }`。既定の文は「ようこそ！」、ボタンは「同意してはじめる」。改行は `\n`。 |
| `allowSave` | `true` でクリア画面に「画像を保存」を出す。既定は `false` で、画像の長押しメニューとドラッグも抑える。 |
| `linkPreview` | `false` でリンクプレビュー画像とアイコンを作らない。既定は `true`。 |

| ゲーム | `settings` のキーと既定値 |
| --- | --- |
| `blocks` | `lines: 10`、`speedMs: 850`、`speedupMs: 35`、`revealFrom: "bottom"`（または `"top"`）。 |
| `territory` | `mask` は必須。`targetPercent: 70`、`lives: 3`、`hazards: 2`、`hazardSpeed: 3.2`。 |
| `shooter` | `lives: 5`、`waveSeconds: 24`、`midBossHp: 20`、`bossHp: 42`、`bulletSpeed: 112`、`autoFire: true`。 |
| `quiz` | `questions` は必須。`count` は1段階の出題数で既定は最大5問、`rate: 60`。`rate` の代わりに `minimumCorrect` を指定可能。 |
| `breaker` | `targetPercent: 80`、`lives: 3`、`ballSpeed: 250`、`toughRows: 2`、`paddleWidth: 78`。 |

陣取りの `mask` は、画像の左上が `[0, 0]`、右下が `[1, 1]` のポリゴンです。例は `[[0.35,0.12],[0.66,0.12],[0.84,0.9],[0.18,0.9]]` です。実際のキャラクターに合わせて調整してください。クイズの `questions` は `text`、2〜4個の `choices`、正しい選択肢の位置 `answer` を持つ配列です。`answer` は先頭が `0` です。

## 報酬を複数段階にする

```json
"images": { "base": "base.webp", "rewards": ["step1.webp", "step2.webp", "step3.webp"] }
```

何段階にするかは開発者が決め、その枚数の画像を段階順に並べます。全部の画像で構図と縦横比を揃えます。縦横比が違う画像はビルドが中央で切り抜き、何枚目かを「注意:」で知らせます。クイズでは `questions` を「段階数 × `count`」問用意すると、段階ごとに別の問題になります。[段階の進み方](games.md#報酬の段階)

## 同意文を決める

配布用ゲームは、初めて開いたプレイヤーに同意文を見せ、同意のボタンを押すまで開始画面も基本画像も表示しません。同意した記録はCookieに1年間残ります。記録はゲームのタイトルと同意文の組み合わせごとに分かれるので、同意文を変えて公開し直すと全員にもう一度尋ねます。Cookieを使えないブラウザでは開くたびに尋ねます。

エージェントは `game.json` を作るときに、画像の内容と配布先を踏まえて同意文の案を開発者に示し、開発者が決めた文を `consent` に入れます。指定がなければ「ようこそ！」です。提案の例は次のとおりです。

- 性的な表現や暴力的な表現を含む場合は、「18歳以上です」などの年齢の確認。あわせて `linkPreview: false` を提案し、SNSのカードやアイコンに絵が出ないようにする。
- 点滅や強い光、音が出ること。公共の場で開くプレイヤーへの注意。
- 画像の転載、再配布、学習利用などについて開発者が求める条件。
- 二次創作や生成画像であることの明示、問い合わせ先。

同意文は画面上の確認です。`base.webp` などのファイルは、URLを直接指定すれば同意なしで取得できます。年齢制限が必要な内容では、公開先のサービスの規約と、開発者に適用される法令の確認を開発者に勧めます。エージェントは法的な助言の代わりにはならないことも伝えます。

## 作者表示、共有、リンクプレビュー

`author` と `links` のURLは `http://` か `https://` で始まるものだけを受け付けます。共有ボタンは端末の共有機能を使い、共有機能のないブラウザではHTTPSで開いたときにリンクをコピーします。どちらも使えない環境ではボタンを表示しません。

ビルドは基本画像から `card.jpg`（1200×630、リンクプレビュー用）、`icon.png`（ホーム画面とタブのアイコン）、`ambient.webp`（背景の色味に使う小さなぼかし画像）を作ります。`card.jpg` と `icon.png` は画像の中で目を引く部分を中心に切り抜きます。X などのSNSは絶対URLの画像を必要とするため、カード表示を使うときは `url` に公開先を指定して再ビルドします。3つとも基本画像だけから作り、報酬画像は使いません。`linkPreview: false` のときは `card.jpg` と `icon.png` を作らず、ページにもプレビュー画像の指定を書きません。

`allowSave` が `false` でも、表示された画像の保存を完全に防ぐことはできません。スクリーンショットやブラウザの開発者機能で取り出せます。

## 画像生成を依頼されたとき

`work/<id>/image.json` を作り、選ばれたサービスに対応するコマンドを使います。既存の出力を残すため、出力ファイルは新しい名前にします。NovelAI は `/ai/generate-image` が対応するモデルを指定してください。サービスのモデルに応じた設定は `parameters` に追加できます。[NovelAI Image Generation API](https://image.novelai.net/docs/index.html)・[PixAI API](https://platform.pixai.art/en/docs/quick-start)

| サービス | 実行環境の変数 | `image.json` の項目 |
| --- | --- | --- |
| `novelai` | `NOVELAI_API_TOKEN` | `prompt`、`model`、任意の `parameters`（幅、高さ、シードなど）。 |
| `pixai` | `PIXAI_API_KEY` | `prompt`、`modelVersionId`、任意の `parameters`（縦横比など）。 |

```sh
npm run game -- generate novelai work/<id>/image.json work/<id>/base.webp
npm run game -- generate pixai work/<id>/image.json work/<id>/base.webp
```

基本画像と報酬画像を生成・取得したら構図を見比べ、必要に応じてエージェントが画像の位置やトリミングを揃えます。
