// 文書の変更履歴（Git）。アプリとは別の、文書だけのリポジトリを使う。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export type Content = string | Uint8Array;
/** リポジトリ内のパスごとの、変更前と変更後。undefined はファイルがないことを表す */
export type Changes = Map<string, { before?: Content; after?: Content }>;
export type Commit = { rev: string; author: string; at: string; message: string };
export type DiffLine = { kind: "same" | "add" | "remove" | "gap"; text: string };

/**
 * 親フォルダにあるアプリのリポジトリ（公開されている）へ誤って記録しないよう、
 * 使うリポジトリを必ず明示する。利用者の Git の設定で結果が変わるのも防ぐ。
 */
function git(repo: string, args: string[], env: Record<string, string> = {}) {
  const inherited = Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"));
  return execFileSync(
    "git",
    [
      `--git-dir=${path.join(repo, ".git")}`,
      `--work-tree=${repo}`,
      "--literal-pathspecs",
      ...["core.quotePath=false", "core.autocrlf=false", "core.hooksPath=/dev/null"].flatMap((c) => ["-c", c]),
      ...["core.attributesFile=/dev/null", "commit.gpgSign=false", "log.showSignature=false"].flatMap((c) => ["-c", c]),
      ...args,
    ],
    {
      cwd: repo,
      env: { ...Object.fromEntries(inherited), ...env } as NodeJS.ProcessEnv,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
}

export function hasCommits(repo: string) {
  if (!fs.existsSync(path.join(repo, ".git"))) return false;
  try {
    git(repo, ["rev-parse", "--verify", "--quiet", "HEAD"]);
    return true;
  } catch {
    return false;
  }
}

export function initRepo(repo: string) {
  if (fs.existsSync(path.join(repo, ".git"))) return;
  fs.mkdirSync(repo, { recursive: true });
  git(repo, ["init", "--quiet", "--initial-branch=main"]);
  // 直接コミットするときも、改行を書き換えない
  git(repo, ["config", "core.autocrlf", "false"]);
  fs.mkdirSync(path.join(repo, ".git/info"), { recursive: true });
  fs.writeFileSync(path.join(repo, ".git/info/exclude"), ".DS_Store\n");
}

/** まだコミットしていない変更があるか */
export const isDirty = (repo: string) => git(repo, ["status", "--porcelain"]) !== "";

function put(repo: string, file: string, content: Content | undefined) {
  const full = path.resolve(repo, file);
  if (!full.startsWith(path.resolve(repo) + path.sep)) {
    throw new Error(`フォルダの外には書き込めません: ${file}`);
  }
  if (content === undefined) return fs.rmSync(full, { force: true });
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

/** ファイルを書き換えてコミットする。失敗したら、ファイルを元に戻してから例外を投げる */
export function commitChanges(
  repo: string,
  changes: Changes,
  { message, author, at }: { message: string; author: string; at: string },
) {
  if (changes.size === 0) return;
  const files = [...changes.keys()];
  try {
    for (const [file, { after }] of changes) put(repo, file, after);
    git(repo, ["add", "--all", "--force", "--", ...files]);
    // メールアドレスは記録しない。Git が必須とするため、実在しない値を入れる
    git(repo, ["commit", "--quiet", `--message=${message}`, "--", ...files], {
      GIT_AUTHOR_NAME: author,
      GIT_AUTHOR_EMAIL: "editor@okf.invalid",
      GIT_AUTHOR_DATE: at,
      GIT_COMMITTER_NAME: "OKF規程スタジオ",
      GIT_COMMITTER_EMAIL: "studio@okf.invalid",
    });
  } catch (e) {
    for (const [file, { before }] of changes) put(repo, file, before);
    try {
      git(repo, ["reset", "--quiet", "--", ...files]);
    } catch {
      // 最初のコミットの前は戻す先がない
    }
    throw e;
  }
}

export const LOG_LIMIT = 200;

/** target（ファイルかフォルダ）を変えたコミット。新しい順 */
export function history(repo: string, target: string): Commit[] {
  if (!hasCommits(repo)) return [];
  return git(repo, ["log", `--max-count=${LOG_LIMIT}`, "--format=%H%x1f%an%x1f%aI%x1f%s", "--", target])
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [rev, author, at, message] = l.split("\x1f");
      return { rev, author, at, message };
    });
}

// マージも、取り込んだ側から見た変更として扱う
const SHOW = ["show", "--format=", "--first-parent", "--diff-merges=first-parent", "--no-renames"];

export const changedFiles = (repo: string, rev: string, target: string) =>
  git(repo, [...SHOW, "--name-only", "-z", rev, "--", target]).split("\0").filter(Boolean);

export function diffOf(repo: string, rev: string, file: string): DiffLine[] {
  const out = git(repo, [...SHOW, "--no-color", "--no-ext-diff", "--no-textconv", "--unified=3", rev, "--", file]);
  const lines: DiffLine[] = [];
  let started = false;
  for (const l of out.split("\n")) {
    if (/^@@ /.test(l)) {
      if (started) lines.push({ kind: "gap", text: "" });
      started = true;
    } else if (started && l && l[0] !== "\\") {
      const kind = l[0] === "+" ? "add" : l[0] === "-" ? "remove" : "same";
      lines.push({ kind, text: l.slice(1).replace(/\r$/, "") });
    }
  }
  return lines;
}
