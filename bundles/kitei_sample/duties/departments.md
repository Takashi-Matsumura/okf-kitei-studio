---
type: 分掌
title: 業務分掌（案）
description: それぞれの部が受け持つ仕事の案。まだ効力はない。
tags: [総務, 分掌, 組織, 検討中]
status: draft
generated: { by: ai-assistant/1.0, at: "2027-01-01T21:01:00Z" }
x-sample-owner: 総務部
x-sample-relations:
  - { to: ../rules/organization.md, type: 上位 }
  - { to: organization-list.md, type: 参考 }
  - { to: ../terms/division-of-duties.md, type: 用語 }
  - { to: ../terms/organization.md, type: 用語 }
  - { to: posts.md, type: 参考 }
  - { to: ../rules/rule-management.md, type: 根拠 }
  - { to: ../rules/authority.md, type: 参考 }
  - { to: ../rules/work-rules.md, type: 参考 }
  - { to: ../rules/evaluation.md, type: 参考 }
  - { to: ../rules/pay.md, type: 参考 }
  - { to: ../rules/condolence.md, type: 参考 }
  - { to: ../rules/travel-expenses.md, type: 参考 }
  - { to: ../rules/expense-claims.md, type: 参考 }
  - { to: ../rules/information-security.md, type: 参考 }
  - { to: ../rules/whistleblowing.md, type: 参考 }
  - { to: ../rules/harassment.md, type: 参考 }
  - { to: ../rules/health-and-safety.md, type: 参考 }
  - { to: ../rules/leave-of-absence.md, type: 参考 }
---

# この文書の位置づけ

架空の会社で検討している案の例であり、効力はない。[組織規程（案）](../rules/organization.md#schedules)の別表とする。[組織](../terms/organization.md)ごとの[分掌](../terms/division-of-duties.md)を示す。部が属する本部は、[組織の一覧（案）](organization-list.md)に示す。役職ごとの分担は、[職務分掌（案）](posts.md)に示す。

# 部ごとの仕事 <a id="departments"></a>

| 部 | 受け持つ仕事 | 関係する規程 |
|---|---|---|
| 営業部 | 得意先への提案、見積もり、受注 | なし |
| 営業企画部 | 販売の計画、売上の分析 | なし |
| 仕入部 | 仕入先の選定、発注 | [職務権限規程](../rules/authority.md#approvers) |
| 物流部 | 商品の保管、配送の手配 | なし |
| 総務部 | 規程の管理、稟議の受付と記録、内部通報の受付 | [規程管理規程](../rules/rule-management.md)、[職務権限規程](../rules/authority.md)、[内部通報規程（案）](../rules/whistleblowing.md#contact) |
| 人事部 | 勤務と休暇の管理、人事評価の取りまとめ、給与の計算、慶弔の届出の受付、健康診断と休職の手続き、ハラスメントの相談 | [就業規則](../rules/work-rules.md)、[人事評価規程（案）](../rules/evaluation.md)、[給与規程（案）](../rules/pay.md)、[慶弔見舞金規程](../rules/condolence.md)、[安全衛生管理規程（案）](../rules/health-and-safety.md)、[休職・復職規程（案）](../rules/leave-of-absence.md)、[ハラスメント防止規程（案）](../rules/harassment.md#consultation) |
| 経理部 | 経費と旅費の精算、支払い、会計の記録 | [経費精算規程](../rules/expense-claims.md)、[出張旅費規程](../rules/travel-expenses.md) |
| 情報システム部 | 情報機器とサービスの管理、情報の事故の受付 | [情報セキュリティ規程](../rules/information-security.md#incident) |

# 2つの部にまたがる仕事 <a id="shared"></a>

| 仕事 | 主に受け持つ部 | 協力する部 |
|---|---|---|
| 商品の仕入れ | 仕入部（発注） | 物流部（受け取りと数の確認）、経理部（支払い） |
| 給与の支払い | 人事部（金額の計算） | 経理部（支払い） |
| 情報機器の購入 | 情報システム部（選定） | 経理部（支払い） |

計算や選定をする部と、支払う部を分ける。1つの部だけで、お金を動かせないようにするためである。

# 決めること <a id="open-issues"></a>

| 番号 | 論点 | この案での置き方 |
|---|---|---|
| 1 | 課ごとの仕事まで書くか | 部までとする。課の分担は部長が決め、変えやすくする |
| 2 | どの部にも書かれていない仕事が出たとき、だれが割り振るか | 総務部が受け付け、関係する部長と相談して決める |
