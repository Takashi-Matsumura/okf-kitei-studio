"use client";

import { useEffect } from "react";

/**
 * URL の # が指す見出しへ移動する。本文は後から届くので、移動した時点では見出しがなく、
 * ブラウザや Next.js に任せると先頭で止まることがある。本文と一緒に置いて使う
 */
export function ScrollToHash() {
  useEffect(() => {
    // 「戻る」で元の位置に戻ったときは動かさない
    if (!location.hash || window.scrollY > 0) return;
    document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }, []);
  return null;
}
