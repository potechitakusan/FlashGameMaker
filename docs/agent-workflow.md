# AIエージェント向け制作手順

## 設定、ビルド、確認

1. Node.js 22以上で `npm ci` を実行します。ゲームとデザインのIDは `npm run game -- catalog` でJSONとして取得できます。画面テーマとシューティングの敵セットは、[縦画面キャプチャ](themes.md) を見せながら別々に選べます。
2. `work/<id>/` に `game.json` と制作ファイルを用意します。`init` コマンドに作業フォルダ名、ゲームのID、基本画像、報酬画像を渡すと（報酬画像は段階順に8枚まで並べられます）、画像を `work/<id>/` に複製して既定設定の `game.json` を作ります。同じ名前の作業フォルダに `game.json` があるときは上書きせずに止まります。`images` の相対パスは `game.json` の場所が基準です。エージェントが開発者から受け取った画像を使う場合は、外部の画像生成サービスへ送る必要がありません。
3. 開発者と同意文を決めます（下の「同意文を決める」）。陣取りのときは、必要なら `automask` で範囲の下書きを作り、`mask` コマンドが出力するプレビュー画像を開発者に見せ、対象範囲を確認します。クイズのときは開発者と問題、選択肢、正解を作ります。1回の配布に複数のゲームを入れるか、ステージごとに画像を変えるか、ステージを順番に開けるか自由に選べるようにするか、ステージごとに難易度を変えるかも開発者に確認します（下の「ステージごとに画像と難易度を変える」「1回の配布に複数のゲームを入れる」）。
4. `build` で同じフォルダの `dist/` に配布物を生成し、報酬画像の縦横比が基本画像と違うときは「注意:」で始まる行を表示するので、切り抜き後の構図を開発者と確認します。続いて`serve` でプレビューを開きます。スマートフォンの縦画面で試遊し、クリアと再挑戦も確認します。ネットワーク経由の試遊と公開手順は [配布と公開](distribution.md) を参照してください。

```sh
npm ci
npm run game -- catalog
npm run game -- init <id> <game> <基本画像> <報酬画像> [2段階目以降の報酬画像...]
npm run game -- automask work/<id>/game.json [背景を透過した切り抜き画像] [--game <ゲームのid>] [--stage <番号>]
npm run game -- mask work/<id>/game.json [--game <ゲームのid>] [--stage <番号>]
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
| `game` | `blocks`、`territory`、`shooter`、`quiz`、`breaker`。`game` か `games` のどちらか一方が必須。 |
| `games` | 1回の配布に入れるゲームの配列（1〜8件）。下の「1回の配布に複数のゲームを入れる」を参照。 |
| `title` | 表示するタイトル。省略するとゲーム種別の名前。`games` を使うときはトップページの見出しで、省略すると「ミニゲーム集」。 |
| `theme` | `tide`、`paper`、`ribbon`。既定値は `tide`。 |
| `enemyPack` | `tide`、`paper`、`ribbon`、`flat`。省略すると `theme` と同じID。シューティングで使用。 |
| `images` | 基本画像 `base` と、報酬画像 `reward`（1枚）または `rewards`（段階順の配列、1〜8枚）のファイルパス。1枚の絵が段階的に変わる形。`reward` と `rewards` はどちらか一方。PNG、JPEG、WebPを推奨。 |
| `stages` | ステージごとの画像と設定の配列（1〜8件）。`images` と `stages` はどちらか一方が必須。下の「ステージごとに画像と難易度を変える」を参照。 |
| `stageSelect` | `sequence`（既定）は前のステージをクリアすると次が開く。`free` は最初から全ステージを選べる。 |
| `settings` | ゲーム種別の設定。下の表を参照。 |
| `credits` | 開発者の素材やコードに関する表示。指定した文字列は `dist/CREDITS.txt` に収録。 |
| `author` | 作者名。文字列、または `{ "name": "…", "url": "https://…" }`。開始画面と結果画面に表示。 |
| `links` | `{ "label": "…", "url": "https://…" }` を4件まで。作品集やSNSへのリンクとして作者名の下に表示。 |
| `shareText` | クリア後に共有ボタンで送る文。省略すると「「タイトル」をクリアしました！」。 |
| `url` | 公開先のURL（配布のトップ）。指定するとリンクプレビュー画像を絶対URLで書き出す。 |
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

1枚の絵が段階的に変わる形です。何段階にするかは開発者が決め、その枚数の画像を段階順に並べます。全部の画像で構図と縦横比を揃えます。縦横比が違う画像はビルドが中央で切り抜き、何枚目かを「注意:」で知らせます。クイズでは `questions` を「段階数 × `count`」問用意すると、段階ごとに別の問題になります。[ステージの進み方](games.md#ステージと報酬)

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
- **クイズ**　共通の `questions` を使うステージは、問題を `count` 問ずつ順に使います。ステージの `settings` に `questions` を書くと、そのステージはその問題を先頭から使います。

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

`games` には1〜8件のゲームを並べます。各ゲームには `game`、`title`、`images` か `stages`、`stageSelect`、`settings`、`enemyPack`、`shareText` を書けます。`theme`、`author`、`links`、`consent`、`allowSave`、`sound`、`linkPreview`、`url`、`credits` は配布全体で1つです。`enemyPack` と `shareText` を配布全体に書くと、各ゲームの既定値になります。

- **ゲームの `id`**　直リンクのフォルダ名と進み具合の記録に使います。半角の英小文字、数字、ハイフンで24文字以内です。省略するとゲーム種別のIDです。同じ種類のゲームを2つ以上入れるときは、それぞれに別の `id` を付けます。`rewards`、`enemies`、`images` は使えません。公開後に `id` を変えると、そのゲームのURLが変わり、プレイヤーの進み具合も引き継がれません。
- **トップページ**　配布のトップ（`dist/index.html`）は、ゲームを選ぶページになります。各ゲームの絵、タイトル、ステージ数、クリアしたステージ数を並べます。
- **直リンク**　各ゲームは `dist/<id>/index.html` を持ちます。公開先が `https://example.com/play/` なら、`https://example.com/play/border/` がそのゲームへの直リンクです。直リンクで開いたプレイヤーにも、初回は同意文を表示します。開始画面と結果画面の「ゲーム選択へ」でトップページに戻れます。
- **`game` を使う形との違い**　`game` を使う配布はゲーム1種類で、トップがそのままゲームの開始画面です。`games` に1件だけ書いた配布は、トップページとゲームのページに分かれます。

## 同意文を決める

配布用ゲームは、初めて開いたプレイヤーに同意文を見せ、同意のボタンを押すまでトップページも開始画面も基本画像も表示しません。同意した記録はCookieに1年間残ります。Cookieを使えないブラウザでは開くたびに尋ねます。

同意の記録は、公開先のホスト名と同意文の組み合わせごとに1つです。複数のゲームを入れた配布では、どのページで同意しても全部のゲームに通用します。同じホスト名に同じ同意文の配布を複数置いた場合も、1回の同意が全部に通用します。同意文を変えて公開し直すと、全員にもう一度尋ねます。同意文が違う配布は、同じホスト名でも別々に尋ねます。

`localhost` やIPアドレスで開いたとき（ローカル配布やLAN内の試遊）は、別々の配布が同じアドレスを使うため、ホスト名では区別できません。そこでビルドが配布ごとにランダムなIDを作り、同意の記録に含めます。IDは `dist/game.json` の `id` で、同じ作業フォルダで再ビルドしても変わりません。`dist/` を消してからビルドすると新しいIDになり、ローカルではもう一度同意を尋ね、進み具合も最初からになります。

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
