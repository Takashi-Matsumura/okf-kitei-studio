<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## 検証用アプリの方針

このアプリは技術検証・デモ用で、開発者1人が自分のパソコンだけで使う。

- 答えたい問い（README）に役立つものだけを作る。ログイン、権限、データベースは、頼まれるまで作らない。
- 計算や判断は `lib/` に置いてテストを書く。画面の部品は `components/`、画面と保存処理は `app/` に置く。
- 同じ役割の画面や部品を2つ作らない。移動した先からは、元の場所に戻れるようにする。
- `127.0.0.1` だけでの待ち受け、`proxy.ts` の Host の検査、防御用のヘッダーを外さない。ほかの人に公開する話になったら、先に安全対策を見直す。
- ブラウザから届く値は、サーバ側で確かめてから使う。取り込んだ文書の HTML は実行しない。
- データを書き換える処理は1か所にまとめ、そこでも `isLocalHost` を確かめる。
- 本物のデータは `private-data/`（Git の対象外）にだけ置く。サンプルは架空のものにする。
- 変更後は型チェック、lint、テストを通す。わかったことは `docs/findings.md` に書く。
