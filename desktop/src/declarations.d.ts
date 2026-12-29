/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />
/// <reference types="vite/client" />

/** The repository root's package.json version, set by vite.main.config.mts. */
declare const __FULLDOTS_VERSION__: string;

/** Whether this build is signed with an Apple certificate, set by vite.main.config.mts. */
declare const __MAC_SIGNED__: boolean;
