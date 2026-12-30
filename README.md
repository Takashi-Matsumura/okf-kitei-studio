# OKFビューア

[Open Knowledge Format](https://github.com/open-knowledge-format/open-knowledge-format)（OKF）v0.3 で書いた文書を閲覧する Next.js アプリです。
**OKF を社内規程の管理に使えるか**を確かめるために作った試作で、実運用向けではありません。OKF の公式プロジェクトとは関係ありません。

![出張旅費規程の第3条を変えたときに、確認すべき文書を一覧にした画面](docs/video-kitei/impact.png)

## できること

- 文書の一覧・詳細・リンクの3次元グラフを表示する
- 見直し期限が切れた文書、期限が近い文書を一覧にする
- 規程の条を変えたとき、確認すべき文書と該当箇所を一覧にする
- リンク切れ、なくなった条、古くなった条番号を警告する

## 検証の結果

- [検証のまとめ](docs/findings.md): できること、できないこと、必要な運用ルール
- [社内ルール案](docs/okf-rules.md): 独自項目や条の目印の使い方

## 使い方

Node.js 22.18 以上が必要です（テストで TypeScript を直接実行するため）。

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 読み込み処理と影響範囲のテスト
npm run typecheck && npm run lint
```

## 同梱のサンプル

| フォルダ | 内容 |
|---|---|
| `bundles/kitei_sample/` | 架空の会社の規程集（14文書）。実在の会社や規程とは関係ありません |
| `bundles/acme_retail/` | OKF 公式リポジトリのサンプルの複製（英語） |

## バンドルの追加

`bundles/<名前>/` に Markdown を置きます。概念に必須なのは frontmatter の `type` だけです。

```markdown
---
type: 業務手順
title: 請求書の発行
stale_after: "2027-04-01"
---

[請求ルール](../rules/billing.md)に従って発行する。
```

「注意が必要」と表示されるのは、廃止・下書き・未知の状態、未確認、再確認の期限切れ、期限の書式不正のいずれかです。

## 見直し期限の一覧

`/<バンドル名>/-/review` に、廃止済みを除く概念を `stale_after` の早い順で表示します。
主管部署は OKF の標準項目ではないため、`x-<作成者>-owner` 形式の独自キー（例: `x-sample-owner`）から読みます。

## 変更の影響範囲

`/<バンドル名>/-/impact` に、概念ごとの被参照数を表示します。概念を選ぶと、それを参照する概念を、該当する条文とともに一覧にします。
リンクがなく名前だけ出てくる箇所は、題名の文字列一致で探します。廃止済みの概念は対象外です。

条を指定するには、見出しに目印を付けて `travel-expenses.md#lodging` のようにリンクします。

```markdown
# 第3条（宿泊費） <a id="lodging"></a>
```

目印がない条は `#article-3` でも指定できますが、条の追加や削除で番号がずれると別の条を指します。
条が見つからない、目印が重複している、注記に書かれた条番号が古い、といった問題は読み込み時に警告します。OKF は `#` の指す先を定めていないため、このビューア独自の取り決めです。
漢数字の条番号（第三条）には対応していません。

検証用に、参照の種類を独自項目で書けます（OKF の標準ではありません）。「手続き」と「参考」は影響が伝わらないとみなし、
間接参照から除きます。直接の参照と、種類の書かれていない参照は除きません。標準の `sources` は「根拠」として扱います。

```yaml
x-sample-relations:
  - { to: ../rules/authority.md, type: 根拠 }   # 根拠 / 用語 / 手続き / 参考
```

## 対応していないもの

- 編集と、Attested Computation の実行・検証
- `index.md` / `log.md` の本文と、画像などのアセットの表示
- v0.2 以前の互換処理（`timestamp`、`# Citations`、パスの旧解決規則）

## ライセンス

[MIT License](LICENSE) です。ただし `bundles/acme_retail/` は OKF 公式リポジトリの複製で、[Apache License 2.0](bundles/LICENSE.md) に従います。
出典と変更点は [bundles/ATTRIBUTION.md](bundles/ATTRIBUTION.md) にあります。
