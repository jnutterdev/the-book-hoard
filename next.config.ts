import { hostname, networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/**
 * This machine's LAN addresses (and its .local name), so a phone on the same
 * network can use `next dev`. Read at startup because DHCP can change them.
 */
function lanDevOrigins(): string[] {
    const addresses = Object.values(networkInterfaces()).flatMap((nets) =>
        (nets ?? []).filter((net) => net.family === "IPv4" && !net.internal).map((net) => net.address),
    );
    const name = hostname();
    return [...addresses, name.endsWith(".local") ? name : `${name}.local`];
}

const nextConfig: NextConfig = {
  allowedDevOrigins: lanDevOrigins(),
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [new URL("https://assets.hardcover.app/**"), new URL("https://covers.openlibrary.org/b/**")],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
