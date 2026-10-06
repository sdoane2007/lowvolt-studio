"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { customerSummary, findCustomerByName, searchCustomers, type Customer } from "@/app/lib/customers";

export type NewCustomerDraft = { name: string; contactName: string; phone: string; email: string; address: string };
export type CustomerChoice = { mode: "existing"; customerId: string } | ({ mode: "new" } & NewCustomerDraft) | { mode: "none" };
export const emptyNewCustomer = (name = ""): CustomerChoice => ({ mode: "new", name, contactName: "", phone: "", email: "", address: "" });

const optionStyle: CSSProperties = { display: "block", width: "100%", textAlign: "left", padding: "9px 12px", borderRadius: 8, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", cursor: "pointer", font: "inherit" };
const tabStyle = (active: boolean): CSSProperties => ({ flex: 1, padding: "8px 10px", borderRadius: 8, border: `1px solid ${active ? "currentColor" : "rgba(127,127,127,.35)"}`, background: active ? "rgba(127,127,127,.12)" : "transparent", color: "inherit", fontWeight: active ? 700 : 500, cursor: "pointer", font: "inherit" });

/** Choose an existing customer of the workspace, enter a new one, or skip. Controlled by the parent's `choice`. */
export function CustomerPicker({ workspaceId, choice, onChange }: { workspaceId: string; choice: CustomerChoice; onChange: (choice: CustomerChoice) => void }) {
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/workspaces/${workspaceId}/customers`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Customers could not be loaded.");
        const active = (payload.customers as Customer[]).filter(customer => !customer.archived);
        if (cancelled) return;
        setCustomers(active); setError("");
        // A workspace with no customers yet goes straight to entering a new one.
        if (!active.length && choice.mode === "existing" && !choice.customerId) onChange(emptyNewCustomer());
      } catch (cause) { if (!cancelled) { setError(cause instanceof Error ? cause.message : "Customers could not be loaded."); setCustomers([]); } }
    })();
    return () => { cancelled = true; };
    // Reload only when the workspace changes; the choice is read once after loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  const matches = useMemo(() => searchCustomers(customers || [], query).slice(0, 8), [customers, query]);
  const selected = choice.mode === "existing" ? customers?.find(customer => customer.id === choice.customerId) : undefined;
  const duplicate = choice.mode === "new" && customers ? findCustomerByName(customers, choice.name) : null;
  const setDraft = (field: keyof NewCustomerDraft, value: string) => { if (choice.mode === "new") onChange({ ...choice, [field]: value }); };

  return <div className="form-field full customer-picker">
    <label>Customer *</label>
    <div style={{ display: "flex", gap: 8, marginBottom: 8 }} role="group" aria-label="Customer">
      <button type="button" style={tabStyle(choice.mode === "existing")} aria-pressed={choice.mode === "existing"} onClick={() => onChange({ mode: "existing", customerId: "" })} disabled={!!customers && !customers.length}>Existing customer</button>
      <button type="button" style={tabStyle(choice.mode === "new")} aria-pressed={choice.mode === "new"} onClick={() => onChange(emptyNewCustomer(choice.mode === "existing" ? query : ""))}>＋ New customer</button>
    </div>
    {error && <small role="alert">{error}</small>}

    {choice.mode === "existing" && (customers == null ? <div className="loading-line" /> : selected
      ? <div style={{ ...optionStyle, cursor: "default", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span><b>{selected.name}</b>{customerSummary(selected) && <small style={{ display: "block", opacity: .75 }}>{customerSummary(selected)}</small>}</span>
          <button type="button" className="print-duplicate" onClick={() => onChange({ mode: "existing", customerId: "" })}>Change</button>
        </div>
      : <>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search customers by name, contact, phone…" aria-label="Search customers" autoComplete="off" />
          <div style={{ display: "grid", gap: 6, marginTop: 8, maxHeight: 260, overflowY: "auto" }}>
            {matches.map(customer => <button type="button" key={customer.id} style={optionStyle} onClick={() => onChange({ mode: "existing", customerId: customer.id })}>
              <b>{customer.name}</b><small style={{ display: "block", opacity: .75 }}>{[customerSummary(customer), `${customer.jobCount} ${customer.jobCount === 1 ? "job" : "jobs"}`].filter(Boolean).join(" · ")}</small>
            </button>)}
            {!matches.length && <small>No customer matches “{query}”. <button type="button" className="print-duplicate" onClick={() => onChange(emptyNewCustomer(query))}>Add “{query}” as a new customer</button></small>}
          </div>
        </>)}

    {choice.mode === "new" && <div className="form-grid" style={{ padding: 0, marginTop: 4 }}>
      <div className="form-field full"><label htmlFor="newCustomerName">Customer name *</label><input id="newCustomerName" value={choice.name} maxLength={120} onChange={event => setDraft("name", event.target.value)} placeholder="Riverside Medical Group" required />
        {duplicate && <small>“{duplicate.name}” is already a customer. <button type="button" className="print-duplicate" onClick={() => onChange({ mode: "existing", customerId: duplicate.id })}>Use existing customer</button></small>}</div>
      <div className="form-field"><label htmlFor="newCustomerContact">Contact name</label><input id="newCustomerContact" value={choice.contactName} maxLength={120} onChange={event => setDraft("contactName", event.target.value)} placeholder="Pat Lee, Facilities" /></div>
      <div className="form-field"><label htmlFor="newCustomerPhone">Phone</label><input id="newCustomerPhone" type="tel" value={choice.phone} maxLength={40} onChange={event => setDraft("phone", event.target.value)} /></div>
      <div className="form-field"><label htmlFor="newCustomerEmail">Email</label><input id="newCustomerEmail" type="email" value={choice.email} maxLength={120} onChange={event => setDraft("email", event.target.value)} /></div>
      <div className="form-field"><label htmlFor="newCustomerAddress">Billing address</label><input id="newCustomerAddress" value={choice.address} maxLength={240} onChange={event => setDraft("address", event.target.value)} /></div>
    </div>}

    {choice.mode === "none"
      ? <small>This project won&apos;t be filed under a customer. <button type="button" className="print-duplicate" onClick={() => onChange({ mode: "existing", customerId: "" })}>Choose a customer</button></small>
      : <small><button type="button" className="print-duplicate" onClick={() => onChange({ mode: "none" })}>Skip — no customer</button></small>}
  </div>;
}

/** The customer part of the create-project request, or an error message when the choice is incomplete. */
export function customerRequest(choice: CustomerChoice): { body: Record<string, unknown> } | { error: string } {
  if (choice.mode === "none") return { body: {} };
  if (choice.mode === "existing") return choice.customerId ? { body: { customerId: choice.customerId } } : { error: "Choose a customer, add a new one, or tap Skip." };
  const customer = { name: choice.name, contactName: choice.contactName, phone: choice.phone, email: choice.email, address: choice.address };
  return customer.name.trim() ? { body: { newCustomer: customer } } : { error: "Enter the new customer's name." };
}
