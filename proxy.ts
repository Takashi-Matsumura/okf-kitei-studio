import { type NextRequest, NextResponse } from "next/server";
import { isLocalHost } from "@/lib/request";

/** ログインの仕組みがないため、このパソコンのブラウザから開いたときだけ応答する */
export function proxy(request: NextRequest) {
  if (isLocalHost(request.headers.get("host"))) return NextResponse.next();
  return new NextResponse("localhost か 127.0.0.1 で開いてください。", {
    status: 403,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
