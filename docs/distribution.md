# 配布と公開

## 配布バージョン

キットのルートにある [`distribution-version.txt`](../distribution-version.txt) に `m.n.p` 形式で番号を記録します。オーナーがキットの公開版を更新するときは、原則として GitHub に公開するバージョン用コミット（例 `version 0.3.0`）の番号と揃えます。

Cloudflare版とダウンロード版のビルドは、ビルド時点の番号をそれぞれの配布物に記録します。トップとステージ選択にある「同意文の再表示」の左に `d 0.3.0` のように表示します。

## ダウンロード版を配布する

`npm run game -- build work/<game-id>/game.json --offline` で `work/<game-id>/download/` に `game-<ゲームのid>.html` を生成します。画像、暗号化した報酬ZIP、効果音の処理、設定、ライセンスをHTML内に入れています。プレイヤーにHTMLを渡し、JavaScriptが動くブラウザでそのファイルを直接開いてもらいます。複数ゲームを配布するときは、それぞれのHTMLを開きます。

ビルドに使う設定や元画像は作業フォルダに置きます。プレイヤーに配るのは `download/` 内のHTMLです。端末のファイルプレビューでゲームが動かない場合は、ブラウザで開いてください。ローカルファイルの設定保存はブラウザに依存し、保存できない環境では開いている間の記録を使います。

## ローカルHTTPでCloudflare版を試す

`npm run game -- serve work/<game-id>/dist` で配布用ファイルを配信します。既定はPC内の `127.0.0.1:4173` です。同じネットワークのスマートフォンから試遊する場合は、ポートとPCのLANアドレスを `npm run game -- serve work/<game-id>/dist 4173 <LANアドレス>` の形式で指定します。そのアドレスをスマートフォンのブラウザで開きます。

`--offline` を付けずに作った `dist/` は、ローカルHTTPでの試遊と Cloudflare Pages の両方に使います。複数のゲームを入れた配布では、表示されたアドレスがゲームを選ぶトップページで、`<アドレス>/<ゲームのid>/` が各ゲームへの直リンクです。

ローカルで開いた配布は、同意と進み具合の記録を配布ごとのランダムなIDで分けます。同じPCで別の配布を同じアドレスとポートで試遊しても、記録は混ざりません。[同意の記録](agent-workflow.md#同意文を決める)

## Cloudflare Pages で配布用ゲームを公開する

### 開発者からエージェントへ渡す情報

開発者に公開手順を聞かれたら、エージェントはこの表をもとに、何をどこで用意するかを1項目ずつ説明します。Cloudflare が発行する値は、画面のコピーボタンでそのまま写します。自由に決められるのはプロジェクト名とブランチ名です。

| 情報 | 用意する場所 | 入力の決まり | 渡し方 |
| --- | --- | --- | --- |
| APIトークン | Cloudflare ダッシュボードの「API Tokens」ページ（個人用は My Profile → API Tokens、アカウント用は Manage Account → API Tokens）。Create Token → Custom Token の Get started → トークン名を入力 → Permissions で Account、Cloudflare Pages、Edit の順に選ぶ → Continue to summary → Create Token。 | Cloudflare が発行する文字列をそのまま使う。作成直後の1回しか表示されない。 | `Sample.env.txt` の `CLOUDFLARE_API_TOKEN=` の右に書く。チャットには貼らない。 |
| アカウントID | ダッシュボードの Workers & Pages → Account Details にある Account ID のコピーボタン。アカウントのホームで検索を開き「Copy account ID」と入力しても写せる。 | Cloudflare が発行する文字列をそのまま使う。 | `Sample.env.txt` の `CLOUDFLARE_ACCOUNT_ID=` の右に書く。 |
| Pages プロジェクト名 | 新しく作る場合は開発者が決める。既にある場合は Workers & Pages の一覧に出ている名前。 | 自由入力。キットが受け付けるのは半角の英小文字、数字、ハイフンで、先頭は英小文字か数字、1〜58文字。日本語、大文字、空白、アンダースコアは使えない。 | チャットで伝える。 |
| ブランチ名 | 開発者が決める。迷ったら `main`。 | 自由入力。キットが受け付けるのは半角の英字、数字、`.`、`_`、`/`、`-` で、先頭は英字か数字、100文字まで。`..` は含められない。 | チャットで伝える。 |
| 新規か既存か | 既存のプロジェクトへ公開するのか、新しく作るのか。 | 新しく作るときは `deploy` の末尾に `--create` を付ける。そのとき指定したブランチが本番用になる。 | チャットで伝える。 |

- **公開URL**　本番は `<プロジェクト名>.pages.dev` です。その名前が他の利用者に使われている場合、Cloudflare がプロジェクト名の後ろにランダムな文字を足します。本番用以外のブランチはプレビューになり、`<ブランチ名>.<プロジェクト名>.pages.dev` で開けます。このときブランチ名は小文字になり、英数字以外はハイフンに置き換わります（`fix/api` は `fix-api`）。
- **認証情報の渡し方**　エージェントは次の手順を開発者に提案します。
  1. 開発者はキットの直下にある `Sample.env.txt` をテキストエディタで開き、使う行の `=` の右に値を書いて保存します。書き終えたらエージェントに知らせます。値そのものはチャットに書きません。
  2. エージェントは `npm run game -- env` を実行します。このコマンドは書かれた値を同じフォルダの `.env` に移し、`Sample.env.txt` を値のない状態に戻して、保存した項目の名前だけを表示します。`.env` は Git の除外対象です。`Sample.env.txt` はキットの一部として公開されるファイルなので、値を残しません。
  3. 以降の `deploy` と `generate` は `.env` を環境変数として読み込みます。`.env` が既にあるときは、新しく書かれた項目だけを置き換えます。
- **エージェントが守ること**　エージェントは `Sample.env.txt` と `.env` の値を読み上げたり、チャット、ログ、コミット、配布物に書いたりしません。`npm run game -- env` を実行する前に `Sample.env.txt` をコミットしません。
- **環境変数で渡す方法**　ファイルを使わずに、エージェントを起動する前の端末で設定することもできます。PowerShell なら `$env:CLOUDFLARE_API_TOKEN = '<トークン>'` と `$env:CLOUDFLARE_ACCOUNT_ID = '<アカウントID>'`、macOS や Linux のシェルなら `export CLOUDFLARE_API_TOKEN='<トークン>'` の形です。端末で設定した値は `.env` の値より優先します。
- **トークンの扱い**　トークンには作業に合わせた有効期限を付けられます。公開が済んだら、同じ API Tokens ページから削除でき、`.env` も消せます。チャットに貼ってしまった場合や、値の入った `Sample.env.txt` をコミットしてしまった場合は、そのトークンを削除して作り直すよう勧めます。
- **Cloudflare のアカウント**　アカウントがない開発者は、Cloudflare のサイトで自分で登録します。登録、ログイン、利用規約への同意は開発者が行います。
- **リンクプレビュー**　SNSのカード表示には公開URLが必要です。初回の公開でURLが決まったら `game.json` の `url` に入れ、ビルドと公開をやり直します。

プロジェクト名とブランチ名の文字の決まりは、キットの `deploy` コマンドが確認している範囲です。この範囲の名前は Cloudflare でも使えます。[Cloudflare のアカウントIDの調べ方](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/)・[Pages のプレビュー公開](https://developers.cloudflare.com/pages/configuration/preview-deployments/)

### 公開の手順

1. 開発者は Cloudflare の対象アカウントで、`Account → Cloudflare Pages → Edit` を持つカスタム API トークンを作ります。作業時間に合わせて有効期限を設定できます。トークンとアカウント ID は `Sample.env.txt` に書き、Pages プロジェクト名と公開先ブランチをエージェントに伝えます。エージェントは `npm run game -- env` で値を `.env` に移します。[APIトークンの作成](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)
2. エージェントはビルド結果でゲームを確認し、`CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` が `.env` か実行環境にある状態で `npm run game -- deploy work/<game-id>/dist <project> <branch>` を実行します。新規プロジェクトの作成も依頼された場合は末尾に `--create` を付けます。公開用ブランチを指定すると本番、その他のブランチはプレビューへの公開です。[Cloudflare Pages の公開手順](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)
3. エージェントは公開URLを確認し、スマートフォンからプレイできること、期待どおりに報酬が表示されることを確かめてから、URL と確認結果を開発者へ返します。

## ライセンス方針

- キット本体のコードとドキュメントは [MITライセンス](../LICENSE) です。キットのコードを取り込んだ配布用ゲームには、そのコードの著作権表示とMITライセンス本文を同梱します。サードパーティーのライブラリや素材の表示も各ライセンスの条件に従います。[Open Source Initiative のMITライセンス](https://opensource.org/license/MIT)
- 共有や再利用を希望する開発者には、自作スクリプトにもMITを選べるようにします。開発者自身の追加コードには任意の利用条件を選択できます。配布用ゲーム全体を自動でMIT扱いにはせず、画像、問題文、フォント、音声などの扱いは個別に明記します。
- キット同梱のテーマ素材は、キットと配布用ゲームで再配布できることを確認し、出典と利用条件を記録します。持ち込み画像や生成画像は、開発者が配布できる権利を確かめます。画像生成サービスの利用規約に加え、参照画像や使用したモデル、LoRAなどに個別の条件があれば確認します。[NovelAI 利用規約](https://novelai.net/terms)・[PixAI API の著作権ガイド](https://platform.pixai.art/en/docs/about/copyright)・[PixAI 利用規約](https://pixai.art/terms)

## キットの GitHub 公開前確認

この確認はキットの初回公開時と、以降の公開版を出す前に実施します。

1. Git のインデックスと公開予定の履歴を確認します。`git ls-files -- maintenance work` が空であることを確認し、`git ls-files` の一覧に `.svn/`、`.env`、認証情報、私用画像、試作や生成途中のファイルが入っていないことを確かめます。`Sample.env.txt` はどの行も `=` の右が空であることを確かめます（`npm test` もこの点を検査します）。公開する履歴にも除外対象がないことを確認します。`.gitignore` は追跡済みファイルや履歴に影響しません。[Git の除外設定](https://git-scm.com/docs/gitignore)
2. 公開予定のコミットだけを別のディレクトリに展開します。README、`docs/`、エージェント向け指示のリンクが解決し、用語、勝利条件、操作、配布方法、ライセンスが互いに一致していることを確認します。`distribution-version.txt` の番号も公開版のコミットに合わせます。公開対象に含まれない管理文書や作業ファイルへの依存があれば、公開前に解消します。
3. 展開先で README に沿って初期セットアップし、オリジナルの検証用画像を使って、単体HTMLの直接起動と Cloudflare版のローカルHTTP試遊を確認します。配布用出力には、平文の報酬画像や認証情報が入っていないことを確かめます。
4. オーナーが公開対象の内容と確認結果を確認します。初回は確認したコミットを GitHub へ公開します。
