import { io } from "next/cache";

/** 鮮度をビルド時の時刻で固定しないよう、リクエスト時の時刻を返す */
export async function requestTime(): Promise<number> {
  await io();
  return Date.now();
}
