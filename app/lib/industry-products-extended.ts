// Additional manufacturer/model entries for the device library (Avigilon Alta & Unity, Verkada, Brivo, Mercury).
// Data lives in industry-products-extended.json so scripts can read it without a TypeScript toolchain.
// Photos: run `npm run photos:fetch` to download each product's manufacturer photo into
// /public/device-models/ and record it in device-photos.json. An entry only becomes a photographed
// tile once its photo is recorded there, so a missing download never shows a broken image; until
// then the model stays selectable in the generic device's manufacturer/model dropdown.
import type { IndustryProduct } from "./industry-products";
import catalog from "./industry-products-extended.json";
import photoManifest from "./device-photos.json";

type ExtendedEntry = Omit<IndustryProduct, "photo"> & { photoPage?: string };
type PhotoRecord = { photo: string; imageSource: string };

const photos = photoManifest as Record<string, PhotoRecord>;

export const extendedIndustryProducts: IndustryProduct[] = (catalog as ExtendedEntry[]).map((entry) => {
  const { id, manufacturer, model, baseSubtype, source, imageSource } = entry;
  const record = photos[id];
  if (record) return { id, manufacturer, model, baseSubtype, source, imageSource: record.imageSource, photo: record.photo };
  return imageSource ? { id, manufacturer, model, baseSubtype, source, imageSource } : { id, manufacturer, model, baseSubtype, source };
});
