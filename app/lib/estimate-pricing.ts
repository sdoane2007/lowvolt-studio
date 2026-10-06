// Turns a price typed on a project estimate into price book changes, so the price is reused on future jobs.
import { PRICE_BOOK_CATEGORIES, linkNameForRow, parseAmount } from "./price-book.ts";

type EstimateRow = { system: string; device: string; manufacturer: string; model: string };
const NOT_SPECIFIED = "Not specified";
const specified = (value: string) => value && value !== NOT_SPECIFIED ? value : "";

/** Reads a typed price ("$1,250", "85.5"). Blank or invalid input returns null. */
export function parsePriceInput(value: string) {
  return parseAmount(value);
}

/** A new price book part for a job line that has no match yet. The job name is saved on it so this line (and future ones) find it. */
export function newPriceBookItemForRow(row: EstimateRow, unitSell: number) {
  const category = (PRICE_BOOK_CATEGORIES as readonly string[]).includes(row.system) ? row.system : "Other";
  return {
    manufacturer: specified(row.manufacturer),
    model: specified(row.model),
    description: row.device,
    category,
    unit: "ea",
    unitSell,
    takeoffDevice: linkNameForRow(row),
    notes: "Price added from a project estimate.",
    active: true,
  };
}
