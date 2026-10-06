// Customer records shared by the customer API, the customers page, and new-project form.
// Kept free of framework imports so it can be unit tested directly in Node.

export type CustomerInput = { name: string; contactName: string; email: string; phone: string; address: string; notes: string };
export type Customer = CustomerInput & { id: string; organizationId: string; archived: boolean; createdAt: number; updatedAt: number; jobCount: number; lastJobAt: number | null };

const line = (value: unknown, max: number) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
const block = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "";

/** Trims and limits customer fields. Returns null when the required name is missing. */
export function cleanCustomer(raw: unknown): CustomerInput | null {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const customer = {
    name: line(input.name, 120),
    contactName: line(input.contactName, 120),
    email: line(input.email, 120).toLowerCase(),
    phone: line(input.phone, 40),
    address: block(input.address, 240),
    notes: block(input.notes, 2000),
  };
  return customer.name ? customer : null;
}

/** A message for input the user should fix, or null when the customer is valid. */
export function customerProblem(customer: CustomerInput) {
  if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) return "Enter a valid email address, or leave it blank.";
  return null;
}

/** Compares customer names ignoring case, spacing, and punctuation, so "ACME Corp." and "Acme Corp" are the same customer. */
export function customerKey(name: string) {
  return name.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function findCustomerByName<T extends { id: string; name: string; archived?: boolean }>(customers: T[], name: string) {
  const key = customerKey(name);
  return key ? customers.find(customer => !customer.archived && customerKey(customer.name) === key) ?? null : null;
}

/** Filters customers by any word in the name, contact, email, phone, or address. */
export function searchCustomers<T extends CustomerInput>(customers: T[], query: string) {
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return customers;
  return customers.filter(customer => {
    const haystack = [customer.name, customer.contactName, customer.email, customer.phone, customer.address].join(" ").toLocaleLowerCase();
    return terms.every(term => haystack.includes(term));
  });
}

/** One-line summary for lists: contact, phone, email. */
export function customerSummary(customer: Pick<CustomerInput, "contactName" | "phone" | "email">) {
  return [customer.contactName, customer.phone, customer.email].filter(Boolean).join(" · ");
}
