export type PageItem = { pageNumber?: number };
export function itemPage(item: PageItem): number { return Number.isInteger(item.pageNumber) && Number(item.pageNumber) > 0 ? Number(item.pageNumber) : 1; }
export function pageItems<T extends PageItem>(items: T[], page: number): T[] { return items.filter(item => itemPage(item) === page); }
export function replacePageItems<T extends PageItem>(items: T[], page: number, replacement: T[]): T[] {
  return [...items.filter(item => itemPage(item) !== page), ...replacement.map(item => ({ ...item, pageNumber: page }))];
}
export function pageSetupJson(value: string | undefined, page: number): string {
  try { const parsed = JSON.parse(value || "{}"); return JSON.stringify(parsed.pages?.[String(page)] || (page === 1 ? parsed : {})); } catch { return "{}"; }
}
