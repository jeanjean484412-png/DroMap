import { NextResponse, type NextRequest } from "next/server";

// Le layout racine ne reçoit pas les paramètres de son segment enfant [lang].
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-dromap-language", request.nextUrl.pathname.split("/")[1]);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/fr/:path*", "/en/:path*"],
};
