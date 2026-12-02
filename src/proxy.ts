import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import type { NextRequest } from "next/server";

const PAGE_PREMIERE_CONNEXION = "/premiere-connexion";

/**
 * Protège les pages : connexion obligatoire, et mot de passe provisoire à
 * remplacer avant tout accès. Les routes /api vérifient elles-mêmes la session.
 */
export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
  const { pathname } = request.nextUrl;

  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (token.doitChangerMotDePasse && pathname !== PAGE_PREMIERE_CONNEXION) {
    return NextResponse.redirect(new URL(PAGE_PREMIERE_CONNEXION, request.url));
  }
  if (!token.doitChangerMotDePasse && pathname === PAGE_PREMIERE_CONNEXION) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/camions/:path*",
    "/carburant/:path*",
    "/chauffeurs/:path*",
    "/compte/:path*",
    "/documents/:path*",
    "/historique/:path*",
    "/maintenance/:path*",
    "/parametres/:path*",
    "/premiere-connexion",
    "/rapports/:path*",
    "/signalements/:path*",
    "/stock/:path*",
    "/utilisateurs/:path*",
    "/voyages/:path*",
  ],
};
