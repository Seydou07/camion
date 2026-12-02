import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { estFaible } from "@/lib/mot-de-passe";

// Hash factice : comparé quand l'email n'existe pas, pour que le temps de
// réponse ne révèle pas quels comptes existent (énumération d'utilisateurs).
let dummyHash: string | null = null;
function getDummyHash() {
  if (!dummyHash) dummyHash = bcrypt.hashSync("mot-de-passe-factice", 10);
  return dummyHash;
}

/** Blocage du compte : 5 échecs consécutifs → 15 minutes (enregistré en base). */
const MAX_ECHECS_COMPTE = 5;
const BLOCAGE_MS = 15 * 60 * 1000;

// Limitation simple des tentatives (mémoire du processus) : 10 échecs / 15 min
// par email. Sur un hébergement multi-instances, prévoir un stockage partagé.
const MAX_ECHECS = 10;
const FENETRE_MS = 15 * 60 * 1000;
const echecs = new Map<string, { count: number; first: number }>();

function estBloque(email: string): boolean {
  const e = echecs.get(email);
  if (!e) return false;
  if (Date.now() - e.first > FENETRE_MS) {
    echecs.delete(email);
    return false;
  }
  return e.count >= MAX_ECHECS;
}

function enregistrerEchec(email: string) {
  const e = echecs.get(email);
  if (!e || Date.now() - e.first > FENETRE_MS) {
    echecs.set(email, { count: 1, first: Date.now() });
  } else {
    e.count += 1;
  }
  if (echecs.size > 10000) echecs.clear(); // borne mémoire
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Email et mot de passe requis");
        }

        const email = String(credentials.email).trim().toLowerCase().slice(0, 254);
        const password = String(credentials.password).slice(0, 200);

        if (estBloque(email)) {
          throw new Error("Trop de tentatives. Réessayez dans quelques minutes.");
        }

        const user = await prisma.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
        });

        // Compte bloqué après trop d'échecs (état en base : valable sur toutes les instances).
        if (user?.bloqueJusqua && user.bloqueJusqua.getTime() > Date.now()) {
          const minutes = Math.ceil((user.bloqueJusqua.getTime() - Date.now()) / 60_000);
          throw new Error(`COMPTE_BLOQUE:${minutes}`);
        }

        const isPasswordValid = await bcrypt.compare(password, user?.password ?? getDummyHash());

        if (!user || !isPasswordValid) {
          enregistrerEchec(email);
          if (user) {
            const tentatives = user.tentativesEchouees + 1;
            await prisma.user.update({
              where: { id: user.id },
              data: {
                tentativesEchouees: tentatives,
                ...(tentatives >= MAX_ECHECS_COMPTE ? { bloqueJusqua: new Date(Date.now() + BLOCAGE_MS), tentativesEchouees: 0 } : {}),
              },
            });
          }
          throw new Error("Identifiants incorrects");
        }

        echecs.delete(email);

        // Mot de passe provisoire (créé par un admin) ou trop faible (ancien
        // compte, mot de passe publié) : changement obligatoire avant tout accès.
        const doitChanger = user.doitChangerMotDePasse || estFaible(password, user.email);
        await prisma.user.update({
          where: { id: user.id },
          data: {
            derniereConnexion: new Date(),
            tentativesEchouees: 0,
            bloqueJusqua: null,
            ...(doitChanger && !user.doitChangerMotDePasse ? { doitChangerMotDePasse: true } : {}),
          },
        });

        return {
          id: String(user.id),
          email: user.email,
          name: user.name,
          role: user.role,
          doitChangerMotDePasse: doitChanger,
          versionMotDePasse: user.motDePasseModifieLe?.getTime() ?? 0,
        };
      },
    }),
  ],
  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60, // 7 jours
  },
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
        token.doitChangerMotDePasse = Boolean(user.doitChangerMotDePasse);
        token.versionMotDePasse = user.versionMotDePasse ?? 0;
      }
      // Après un changement de mot de passe ou d'identifiant : on relit le compte.
      if (trigger === "update" && token.id) {
        const compte = await prisma.user.findUnique({
          where: { id: Number(token.id) },
          select: { name: true, email: true, role: true, doitChangerMotDePasse: true, motDePasseModifieLe: true },
        });
        if (compte) {
          token.versionMotDePasse = compte.motDePasseModifieLe?.getTime() ?? 0;
          token.name = compte.name;
          token.email = compte.email;
          token.role = compte.role;
          token.doitChangerMotDePasse = compte.doitChangerMotDePasse;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as Record<string, unknown>).role = token.role;
        (session.user as Record<string, unknown>).id = token.id;
        session.user.doitChangerMotDePasse = Boolean(token.doitChangerMotDePasse);
        session.user.versionMotDePasse = token.versionMotDePasse ?? 0;
        if (token.name) session.user.name = token.name;
        if (token.email) session.user.email = token.email;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
};
