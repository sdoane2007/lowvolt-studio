import type { priceBookItems } from "@/db/schema";
import type { PriceBookItem } from "./price-book";

export function publicItem(row: typeof priceBookItems.$inferSelect): PriceBookItem {
  return { id: row.id, partNumber: row.partNumber, manufacturer: row.manufacturer, model: row.model, description: row.description, category: row.category, vendor: row.vendor, unit: row.unit, unitCost: row.unitCost, unitSell: row.unitSell, laborHours: row.laborHours, takeoffDevice: row.takeoffDevice, notes: row.notes, active: row.active, updatedAt: row.updatedAt };
}
