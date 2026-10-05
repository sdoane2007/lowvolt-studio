// Additional manufacturer/model entries for the device library.
// These carry no bundled photo, so device-catalog.ts adds them to the manufacturer/model
// dropdown of the matching generic device (baseSubtype) without creating a photo tile.
// When a verified product photo is added under /public/device-models/, set `photo` and
// `imageSource` on the entry to promote it to a photographed tile.
import type { IndustryProduct } from "./industry-products";

const ALTA_INSTALL = "https://www.avigilon.com/fs/documents/avigilon-alta-access-control-system-install-en.pdf";
const ALTA_POWER = "https://support.avigilon.com/s/article/Power-Requirements-for-Avigilon-Alta-Access-Hardware?language=en_US";
const ALTA_PRICE_LIST = "https://technologyinstallpartners.com/wp-content/uploads/2025/01/Avigilon-Alta-Access-Control.pdf";
const ALTA_READERS = "https://www.avigilon.com/fs/documents/avigilon-smart-readers-v2-datasheet-en.pdf";
const ALTA_SDC = "https://www.avigilon.com/fs/documents/avigilon-single-door-controller-datasheet-en.pdf";
const ALTA_MP1502 = "https://www.avigilon.com/fs/documents/SEP-9-DRAFT-avigilon-alta-access-ac-mer-cont-mp1502-datasheet-en.pdf";
const ALTA_CAMERAS = "https://secureussolutions.com/avigilon-alta-security-cameras/";
const VERKADA_PRICING = "https://www.verkada.com/pricing";
const VERKADA_DOCS = "https://www.verkada.com/ko-kr/docs/";
const VERKADA_PARTS = "https://nttxstore.jp/shop/c/c050705_p43/";

const alta = (id: string, model: string, baseSubtype: string, source: string): IndustryProduct => ({ id: `avigilon-alta-${id}`, manufacturer: "Avigilon Alta", model, baseSubtype, source });
const verkada = (id: string, model: string, baseSubtype: string, source: string): IndustryProduct => ({ id: `verkada-${id}`, manufacturer: "Verkada", model, baseSubtype, source });

export const extendedIndustryProducts: IndustryProduct[] = [
  // ── Avigilon Alta Access (formerly Openpath) ────────────────────────────────
  alta("op-cr-sdc", "OP-CR-SDC Single Door Controller", "poe-door-controller", ALTA_SDC),
  alta("op-cr-sdc-2door", "OP-CR-SDC Single Door Controller (2 entries)", "two-door-controller", ALTA_SDC),
  alta("op-cr-acc", "OP-CR-ACC Access Control Core (Smart Hub)", "four-door-controller", ALTA_INSTALL),
  alta("op-4ectr", "OP-4ECTR 4-Door Controller (Legacy)", "four-door-controller", ALTA_POWER),
  alta("ac-mer-cont-mp1501", "AC-MER-CONT-MP1501 Mercury MP1501", "intelligent-system-controller", ALTA_PRICE_LIST),
  alta("ac-mer-cont-mp1502", "AC-MER-CONT-MP1502 Mercury MP1502", "intelligent-system-controller", ALTA_MP1502),
  alta("ac-mer-cont-mp2500", "AC-MER-CONT-MP2500 Mercury MP2500", "intelligent-system-controller", ALTA_PRICE_LIST),
  alta("op-ex-4e", "OP-EX-4E 4-Port Expansion Board", "door-interface-module", ALTA_POWER),
  alta("op-ex-8e", "OP-EX-8E 8-Port Expansion Board", "door-interface-module", ALTA_POWER),
  alta("op-16em", "OP-16EM 16-Port Elevator Expansion Board", "door-interface-module", ALTA_POWER),
  alta("op-ex-32s", "OP-EX-32S 32-Input Expansion Board", "door-interface-module", ALTA_POWER),
  alta("op-ac-mer-con-mr50", "OP-AC-MER-CON-MR50 Mercury MR50-S3", "door-interface-module", ALTA_PRICE_LIST),
  alta("op-ac-mer-con-mr52-s3b", "OP-AC-MER-CON-MR52-S3B Mercury MR52-S3B", "door-interface-module", ALTA_PRICE_LIST),
  alta("op-ac-mer-con-mr16in", "OP-AC-MER-CON-MR16IN Mercury MR16IN", "door-interface-module", ALTA_PRICE_LIST),
  alta("op-ac-mer-con-mr16out", "OP-AC-MER-CON-MR16OUT Mercury MR16OUT", "door-interface-module", ALTA_PRICE_LIST),
  alta("op-lock-gw", "OP-LOCK-GW Wireless Lock Gateway", "access-gateway", ALTA_PRICE_LIST),
  alta("op-r2x-stnd", "OP-R2X-STND Smart Reader v2", "wall-reader", ALTA_READERS),
  alta("op-r2x-mull", "OP-R2X-MULL Smart Reader v2 Mullion", "mullion-reader", ALTA_READERS),
  alta("op-rkp-stnd", "OP-RKP-STND Smart Keypad Reader", "reader-keypad", ALTA_INSTALL),
  alta("op-rkp-mull", "OP-RKP-MULL Smart Keypad Reader Mullion", "reader-keypad", ALTA_INSTALL),
  alta("op-r2x-embd", "OP-R2X-EMBD Embedded USB Smart Reader", "wall-reader", ALTA_INSTALL),
  alta("op-vid-pro-rdr", "OP-VID-PRO-RDR Video Reader Pro", "wall-reader", ALTA_INSTALL),
  alta("op-vid-pro-int", "OP-VID-PRO-INT Video Intercom Reader Pro", "video-door-station", ALTA_INSTALL),
  // ── Avigilon Alta Video ─────────────────────────────────────────────────────
  alta("a5-dome-5mp", "A5 Dome 5MP", "dome-camera", "https://www.avigilon.com/fs/documents/Avigilon_Alta_A5_Dome_Datasheet_10-2025-SD01.pdf"),
  alta("a5-dome-4k", "A5 Dome 4K", "dome-camera", "https://www.avigilon.com/fs/documents/Avigilon_Alta_A5_Dome_Datasheet_10-2025-SD01.pdf"),
  alta("h6sl-dome", "H6SL Dome", "dome-camera", "https://www.avigilon.com/fs/documents/avigilon-h6sl-alta-datasheet-en.pdf"),
  alta("h6-mini-dome", "H6 Mini Dome", "dome-camera", ALTA_CAMERAS),
  alta("a5-bullet", "A5 Bullet", "bullet-camera", "https://www.avigilon.com/security-cameras/a5-bullet"),
  alta("h6sl-bullet", "H6SL Bullet", "bullet-camera", "https://www.avigilon.com/fs/documents/avigilon-h6sl-alta-datasheet-en.pdf"),
  alta("h6a-bullet", "H6A Bullet", "bullet-camera", ALTA_CAMERAS),
  alta("a5-360", "A5 360", "fisheye-camera", "https://www.avigilon.com/fs/documents/Avigilon_Alta_A5_360_Camera_Datasheet_05-2026-RK03.pdf"),
  alta("h5a-multisensor", "H5A Multisensor", "multisensor-camera", "https://www.avigilon.com/security-cameras/h5a-multisensor"),
  alta("cloud-connector", "Alta Cloud Connector", "vms-server", "https://www.avigilon.com/fs/documents/Avigilon_Alta_A5_Dome_Datasheet_10-2025-SD01.pdf"),

  // ── Mercury MP series (open hardware, also used by Alta / LenelS2 / Genetec) ─
  { id: "mercury-mp1501", manufacturer: "Mercury", model: "MP1501", baseSubtype: "intelligent-system-controller", source: ALTA_PRICE_LIST },
  { id: "mercury-mp1502", manufacturer: "Mercury", model: "MP1502", baseSubtype: "intelligent-system-controller", source: ALTA_MP1502 },
  { id: "mercury-mp2500", manufacturer: "Mercury", model: "MP2500", baseSubtype: "intelligent-system-controller", source: ALTA_PRICE_LIST },

  // ── Verkada ─────────────────────────────────────────────────────────────────
  verkada("cd22", "CD22 Indoor Dome", "dome-camera", VERKADA_PRICING),
  verkada("cd32", "CD32 Indoor Dome", "dome-camera", VERKADA_PRICING),
  verkada("cd43", "CD43 Indoor Dome", "dome-camera", VERKADA_PRICING),
  verkada("cd53", "CD53 Indoor Dome", "dome-camera", VERKADA_PRICING),
  verkada("cd63", "CD63 Indoor Dome", "dome-camera", VERKADA_PRICING),
  verkada("cd53-e", "CD53-E Outdoor Dome", "dome-camera", VERKADA_PRICING),
  verkada("cb52-e", "CB52-E Bullet", "bullet-camera", VERKADA_PRICING),
  verkada("cb52-te", "CB52-TE Telephoto Bullet", "bullet-camera", VERKADA_PRICING),
  verkada("cb53-e", "CB53-E Bullet", "bullet-camera", VERKADA_DOCS),
  verkada("cb53-te", "CB53-TE Telephoto Bullet", "bullet-camera", VERKADA_DOCS),
  verkada("cb63-e", "CB63-E Bullet", "bullet-camera", VERKADA_DOCS),
  verkada("cb63-te", "CB63-TE Telephoto Bullet", "bullet-camera", VERKADA_DOCS),
  verkada("command-connector", "Command Connector", "vms-server", VERKADA_DOCS),
  verkada("ac42", "AC42 4-Door Controller", "four-door-controller", VERKADA_PARTS),
  verkada("ac43", "AC43 4-Door Controller", "four-door-controller", VERKADA_DOCS),
  verkada("ac62", "AC62 16-Door Controller", "four-door-controller", VERKADA_PARTS),
  verkada("ad33", "AD33 Door Reader", "wall-reader", VERKADA_DOCS),
  verkada("ad34", "AD34 Multi-Format Door Reader", "wall-reader", VERKADA_PARTS),
  verkada("td52", "TD52 Video Intercom", "video-door-station", VERKADA_DOCS),
  verkada("bp41", "BP41 Alarm Panel", "intrusion-panel-generic", VERKADA_PARTS),
  verkada("br12", "BR12 Wired Surface Door Contact", "surface-contact", VERKADA_PARTS),
  verkada("br13", "BR13 Wired Recessed Door Contact", "recessed-contact", VERKADA_PARTS),
  verkada("bz11", "BZ11 Horn Speaker", "paging-horn", VERKADA_PARTS),
];
