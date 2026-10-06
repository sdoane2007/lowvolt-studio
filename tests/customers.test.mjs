import test from "node:test";
import assert from "node:assert/strict";
import { cleanCustomer, customerKey, customerProblem, customerSummary, findCustomerByName, searchCustomers } from "../app/lib/customers.ts";
import { cleanSettings, defaultProposal } from "../app/lib/proposal.ts";

test("customers need a name and fields are trimmed and limited", () => {
  assert.equal(cleanCustomer({ contactName: "Pat" }), null);
  assert.equal(cleanCustomer(null), null);
  const customer = cleanCustomer({ name: "  Riverside   Medical ", email: " Pat@Example.COM ", phone: "555-0100", address: "1 Main St\r\nSuite 2", notes: "x".repeat(5000), extra: "ignored" });
  assert.deepEqual(Object.keys(customer), ["name", "contactName", "email", "phone", "address", "notes"]);
  assert.equal(customer.name, "Riverside Medical");
  assert.equal(customer.email, "pat@example.com");
  assert.equal(customer.address, "1 Main St\nSuite 2");
  assert.equal(customer.notes.length, 2000);
});

test("email must look like an email when given", () => {
  assert.equal(customerProblem(cleanCustomer({ name: "A" })), null);
  assert.equal(customerProblem(cleanCustomer({ name: "A", email: "a@b.co" })), null);
  assert.match(customerProblem(cleanCustomer({ name: "A", email: "not-an-email" })), /valid email/);
});

test("duplicate names are detected ignoring case and punctuation, but archived customers don't block reuse", () => {
  assert.equal(customerKey("ACME Corp."), customerKey("acme corp"));
  const list = [{ id: "1", name: "Acme Corp", archived: false }, { id: "2", name: "Old Co", archived: true }];
  assert.equal(findCustomerByName(list, "acme  CORP.").id, "1");
  assert.equal(findCustomerByName(list, "Old Co"), null);
  assert.equal(findCustomerByName(list, "  "), null);
});

test("search matches any field and every word", () => {
  const list = [cleanCustomer({ name: "Riverside Medical", contactName: "Pat Lee", phone: "555-0100" }), cleanCustomer({ name: "Lakeview School", address: "9 River Rd" })];
  assert.deepEqual(searchCustomers(list, "river").map(c => c.name), ["Riverside Medical", "Lakeview School"]);
  assert.deepEqual(searchCustomers(list, "pat river").map(c => c.name), ["Riverside Medical"]);
  assert.equal(searchCustomers(list, "").length, 2);
  assert.equal(customerSummary(list[0]), "Pat Lee · 555-0100");
});

test("a new proposal fills the client block from the project's customer", () => {
  const project = { id: "abcd1234", name: "Clinic Remodel", siteName: "North Clinic", address: "5 Elm", companyName: "LowVolt Co" };
  const settings = cleanSettings(null, "LowVolt Co");
  const withCustomer = defaultProposal({ ...project, customer: { name: "Riverside Medical", contactName: "Pat Lee, Facilities", email: "pat@example.com", phone: "555-0100", address: "1 Main St" } }, settings, null);
  assert.equal(withCustomer.clientName, "Riverside Medical");
  assert.equal(withCustomer.clientContact, "Pat Lee, Facilities");
  assert.equal(withCustomer.clientEmail, "pat@example.com");
  assert.equal(withCustomer.clientPhone, "555-0100");
  assert.equal(withCustomer.clientAddress, "1 Main St");
  // Without a customer, behavior is unchanged.
  const without = defaultProposal(project, settings, null);
  assert.equal(without.clientName, "LowVolt Co");
  assert.equal(without.clientContact, "");
});
