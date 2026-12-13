// Vite's types for the bundled imports (stylesheets, assets). TypeScript 6+ checks side-effect imports such as
// `import "./base.css"` (styles/index.ts) and needs these declarations.
/// <reference types="vite/client" />
/** Version of this build, set by vite.config.ts (undefined where the config is not used, e.g. in unit tests). */
declare const __APP_VERSION__: string | undefined;
