/**
 * このパソコンを指す Host か。別のドメインを 127.0.0.1 に向けて開かせる攻撃
 * （DNS rebinding）では Origin と Host が一致してしまうため、Host の値そのものを確かめる。
 */
export const isLocalHost = (host: string | null) =>
  /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host ?? "");

/** URL の一部を読める文字に戻す。壊れた表記は、見つからない文書として扱えるようそのまま返す */
export function decodeParam(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
