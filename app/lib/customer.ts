export type Customer = { id: string; name: string; contactName: string; email: string; phone: string; address: string; notes: string; updatedAt: number };
export type CustomerInput = Omit<Customer, "id" | "updatedAt">;

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function cleanCustomer(raw: Record<string, unknown>): CustomerInput | null {
  const customer = { name: text(raw.name, 120).replace(/\s+/g, " "), contactName: text(raw.contactName, 120), email: text(raw.email, 254).toLowerCase(), phone: text(raw.phone, 40), address: text(raw.address, 400), notes: text(raw.notes, 2000) };
  return customer.name ? customer : null;
}
