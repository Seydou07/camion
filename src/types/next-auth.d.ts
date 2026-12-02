import "next-auth";

declare module "next-auth" {
  interface User {
    role?: string;
    doitChangerMotDePasse?: boolean;
  }

  interface Session {
    user: {
      id?: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role?: string;
      /** Mot de passe provisoire à remplacer avant tout accès. */
      doitChangerMotDePasse?: boolean;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: string;
    id?: string;
    doitChangerMotDePasse?: boolean;
  }
}
