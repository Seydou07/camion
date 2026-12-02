import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import type { NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });

  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/camions/:path*",
    "/carburant/:path*",
    "/chauffeurs/:path*",
    "/documents/:path*",
    "/historique/:path*",
    "/maintenance/:path*",
    "/parametres/:path*",
    "/rapports/:path*",
    "/signalements/:path*",
    "/stock/:path*",
    "/utilisateurs/:path*",
    "/voyages/:path*",
  ],
};
