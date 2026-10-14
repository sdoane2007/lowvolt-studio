// Customer sites (service locations) shared by the API, customer pages, and the new-project form.
// Kept free of framework imports so it can be unit tested directly in Node.

export type CustomerSiteInput = { name: string; address: string; contactName: string; phone: string; notes: string };
export type CustomerSite = CustomerSiteInput & { id: string; customerId: string; archived: boolean; createdAt: number; updatedAt: number; jobCount: number };

const line = (value: unknown, max: number) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
const block = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "";

/** Trims and limits site fields. Returns null when the site has neither a name nor an address. Limits match the project's site fields. */
export function cleanSite(raw: unknown): CustomerSiteInput | null {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const site = {
    name: line(input.name, 120),
    address: line(input.address, 220),
    contactName: line(input.contactName, 120),
    phone: line(input.phone, 40),
    notes: block(input.notes, 2000),
  };
  return site.name || site.address ? site : null;
}

/** Same site when the name and address match, ignoring case and spacing. */
export function siteKey(name: string, address: string) {
  const normal = (value: string) => value.toLocaleLowerCase().trim().replace(/\s+/g, " ");
  return `${normal(name)}|${normal(address)}`;
}

export function findSite<T extends { name: string; address: string; archived?: boolean }>(sites: T[], name: string, address: string) {
  if (!name.trim() && !address.trim()) return null;
  const key = siteKey(name, address);
  return sites.find(site => !site.archived && siteKey(site.name, site.address) === key) ?? null;
}

/** What to call a site in lists: its name, or the address when it has no name. */
export function siteLabel(site: Pick<CustomerSiteInput, "name" | "address">) {
  return site.name || site.address || "Unnamed site";
}
