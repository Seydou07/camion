import type { NextConfig } from "next";
import withPWAInit from "@ducanh2912/next-pwa";

const nextConfig: NextConfig = {
  turbopack: {},
  // En dev, Next.js décompile les routes non visitées récemment (recompilation
  // à chaque retour dessus). On garde beaucoup plus de pages "chaudes" en
  // mémoire pour éviter ces rechargements de plusieurs secondes en usage normal.
  onDemandEntries: {
    maxInactiveAge: 60 * 60 * 1000,
    pagesBufferLength: 20,
  },
};

const config = withPWAInit({
  dest: "public",
  register: true,
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: true,
  disable: process.env.NODE_ENV === "development",
  workboxOptions: {
    skipWaiting: true,
    disableDevLogs: true,
  },
})(nextConfig);

export default config;
