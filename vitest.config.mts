import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const fromRoot = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
    resolve: {
        alias: {
            "@": fromRoot("./src"),
            // The real package throws outside a React Server build.
            "server-only": fromRoot("./src/test/server-only.ts"),
        },
    },
    test: {
        environment: "node",
        include: ["src/**/*.test.ts"],
        setupFiles: ["./src/test/setup.ts"],
    },
});
