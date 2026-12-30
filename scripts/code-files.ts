/** Every kind of file that can hold our code. `scripts/test-files.test.ts` compares it with what Bun runs. */
export const CODE_EXTENSIONS = ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs"] as const;
export const CODE_FILE = `*.{${CODE_EXTENSIONS.join(",")}}`;
export const IS_CODE = /\.[cm]?[jt]sx?$/u;
export const IS_DECLARATION = /\.d\.[cm]?ts$/u;
export const TEST_FILE = /\.(?:type-)?test\.[cm]?[jt]sx?$/u;
