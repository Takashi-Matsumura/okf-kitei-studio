# OKFビューア

[Open Knowledge Format](https://github.com/open-knowledge-format/open-knowledge-format) v0.3 のバンドルを、一覧・詳細・リンクグラフで閲覧する Next.js アプリです。

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 読み込み処理のテスト
npm run typecheck && npm run lint
```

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

## 対応していないもの

- 編集と、Attested Computation の実行・検証
- `index.md` / `log.md` の本文と、画像などのアセットの表示
- v0.2 以前の互換処理（`timestamp`、`# Citations`、パスの旧解決規則）

同梱サンプルの出典は `bundles/ATTRIBUTION.md` にあります。
