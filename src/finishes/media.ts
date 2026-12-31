declare global {
  var __HOUSEPLAN_FINISH_ANCHOR__: string | undefined;
}

// Both frontend builds resolve references against their own local asset directory.
// The Node test build deliberately has no browser URLs.
const files: Readonly<Record<string, string>> = { /* FINISH_MEDIA_FILES */ };
export const finishPreviewOrder: readonly string[] = [ /* FINISH_PREVIEW_ORDER */ ];
export function finishMedia(file: string): string | undefined {
  const name = files[file];
  return name ? new URL(name, globalThis.__HOUSEPLAN_FINISH_ANCHOR__).href : undefined;
}
