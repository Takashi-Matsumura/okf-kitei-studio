# サンプルの出典

`acme_retail/` は [open-knowledge-format/open-knowledge-format](https://github.com/open-knowledge-format/open-knowledge-format)
（commit `dfef2d1`、Apache-2.0）の `bundles/acme_retail` を複製したものです。
変更点: `viz.html` を除外。ライセンス全文は `LICENSE.md` を参照。

## 注意: 検証スクリプトは参考用です

`acme_retail/attesters/sql_equality.py` を実運用の検証に使わないでください。
自動セキュリティレビューで次の2点を指摘されています（指摘の妥当性は未検証）。

- コメント除去の方法により、承認済みと異なる SQL を一致と判定する可能性がある
- パラメータの値を照合しないため、異なる条件の計算結果も合格になりうる

このビューアはスクリプトを実行しません。
