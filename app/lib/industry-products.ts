// Product identity and manufacturer photo provenance. Images are bundled locally.
import { extendedIndustryProducts } from "./industry-products-extended";
export type IndustryProduct = { id: string; manufacturer: string; model: string; baseSubtype: string; source: string; imageSource?: string; photo?: string; disableFov?: boolean };
export const industryProducts: IndustryProduct[] = [
  {
    "id": "aiphone-ix-dvf",
    "manufacturer": "Aiphone",
    "model": "IX-DVF",
    "baseSubtype": "video-door-station",
    "source": "https://www.aiphone.com/products/ix-dvf/",
    "imageSource": "https://www.aiphone.com/wp-content/uploads/IX-DVF_500x375.jpg",
    "photo": "/device-models/expanded-aiphone-ix-dvf.jpg"
  },
  {
    "id": "aiphone-ix-dv",
    "manufacturer": "Aiphone",
    "model": "IX-DV",
    "baseSubtype": "video-door-station",
    "source": "https://www.aiphone.com/products/ix-dv/",
    "imageSource": "https://www.aiphone.com/wp-content/uploads/IX-DV_500x375.jpg",
    "photo": "/device-models/expanded-aiphone-ix-dv.jpg"
  },
  {
    "id": "aiphone-ix-dvf-pr",
    "manufacturer": "Aiphone",
    "model": "IX-DVF-PR",
    "baseSubtype": "video-door-station",
    "source": "https://www.aiphone.com/products/ix-dvf-pr/",
    "imageSource": "https://www.aiphone.com/wp-content/uploads/IX-DVF-PR_500x375-1.jpg",
    "photo": "/device-models/expanded-aiphone-ix-dvf-pr.jpg"
  },
  {
    "id": "aiphone-ix-mv7-hb",
    "manufacturer": "Aiphone",
    "model": "IX-MV7-HB",
    "baseSubtype": "master-station",
    "source": "https://www.aiphone.com/products/ix-mv7-hb/",
    "imageSource": "https://www.aiphone.com/wp-content/uploads/IX-MV7-HB_500x375.jpg",
    "photo": "/device-models/expanded-aiphone-ix-mv7-hb.jpg"
  },
  {
    "id": "aiphone-ix-mv7-w",
    "manufacturer": "Aiphone",
    "model": "IX-MV7-W",
    "baseSubtype": "master-station",
    "source": "https://www.aiphone.com/products/ix-mv7-w/",
    "imageSource": "https://www.aiphone.com/wp-content/uploads/IX-MV7-W_500x375.jpg",
    "photo": "/device-models/expanded-aiphone-ix-mv7-w.jpg"
  },
  {
    "id": "axis-p3285-lve",
    "manufacturer": "Axis",
    "model": "P3285-LVE",
    "baseSubtype": "dome-camera",
    "source": "https://www.axis.com/products/axis-p3285-lve",
    "imageSource": "https://www.axis.com/sites/axis/files/2025-07/p3285lv_10mm_wall_angle_left_2502_Productimagewithcropping.png",
    "photo": "/device-models/expanded-axis-p3285-lve.jpg"
  },
  {
    "id": "axis-c1310-e-mk-ii",
    "manufacturer": "Axis",
    "model": "C1310-E Mk II",
    "baseSubtype": "paging-horn",
    "source": "https://www.axis.com/products/axis-c1310-e-mk-ii",
    "imageSource": "https://www.axis.com/sites/axis/files/2023-12/c1310e_mkII_angle_left_2310-Productimageswithcropping.png",
    "photo": "/device-models/expanded-axis-c1310-e-mk-ii.jpg"
  },
  {
    "id": "ubiquiti-pro-max-24-poe",
    "manufacturer": "Ubiquiti",
    "model": "USW-Pro-Max-24-PoE",
    "baseSubtype": "switch",
    "source": "https://techspecs.ui.com/unifi/switching/usw-pro-max-24-poe?s=eu",
    "imageSource": "https://cdn.ecomm.ui.com/products/58922518-88f6-4c75-89c1-f57ba3d8253a/797246c6-70eb-4606-be9a-77515ac74451.png",
    "photo": "/device-models/expanded-ubiquiti-pro-max-24-poe.jpg"
  },
  {
    "id": "ubiquiti-u7-pro",
    "manufacturer": "Ubiquiti",
    "model": "U7-Pro",
    "baseSubtype": "wap",
    "source": "https://techspecs.ui.com/unifi/wifi/u7-pro?s=eu",
    "imageSource": "https://cdn.ecomm.ui.com/products/fa8dd4e4-36c8-4c79-a928-22c7bff2ce29/ab5bc8a4-6135-402e-a695-e3ea5e16d3e6.png",
    "photo": "/device-models/expanded-ubiquiti-u7-pro.jpg"
  },
  {
    "id": "ubiquiti-udm-se",
    "manufacturer": "Ubiquiti",
    "model": "UDM-SE",
    "baseSubtype": "firewall-gateway",
    "source": "https://techspecs.ui.com/unifi/cloud-gateways/udm-se",
    "imageSource": "https://cdn.ecomm.ui.com/products/1b6fcc08-a6b8-4496-a831-6125a47c412f/1aaaac38-597b-4125-b0de-7a2671580b21.png",
    "photo": "/device-models/expanded-ubiquiti-udm-se.jpg"
  },
  {
    "id": "potter-ipa-60",
    "manufacturer": "Potter",
    "model": "IPA-60",
    "baseSubtype": "fire-alarm-panel",
    "source": "https://www.pottersignal.com/ipa-fire-alarm/fire-control-panels/fire-control-panel-ipa-60",
    "imageSource": "https://www.pottersignal.com/product/images/IPA-60.png",
    "photo": "/device-models/expanded-potter-ipa-60.jpg"
  },
  {
    "id": "potter-ipa-100",
    "manufacturer": "Potter",
    "model": "IPA-100",
    "baseSubtype": "fire-alarm-panel",
    "source": "https://www.pottersignal.com/ipa-fire-alarm/fire-control-panels",
    "imageSource": "https://www.pottersignal.com/product/images/IPA-100.png",
    "photo": "/device-models/expanded-potter-ipa-100.jpg"
  },
  {
    "id": "potter-ipa-4000",
    "manufacturer": "Potter",
    "model": "IPA-4000",
    "baseSubtype": "fire-alarm-panel",
    "source": "https://www.pottersignal.com/ipa-fire-alarm/fire-control-panels/fire-control-panel-ipa-4000",
    "imageSource": "https://www.pottersignal.com/product/images/IPA-4000.png",
    "photo": "/device-models/expanded-potter-ipa-4000.jpg"
  },
  {
    "id": "altronix-netway8bt",
    "manufacturer": "Altronix",
    "model": "NetWay8BT",
    "baseSubtype": "poe-injector",
    "source": "https://www.altronix.com/products/NETWAY8BT",
    "imageSource": "https://www.altronix.com/images/products/netway8bt/main.jpg",
    "photo": "/device-models/expanded-altronix-netway8bt.jpg"
  },
  {
    "id": "altronix-tango1b",
    "manufacturer": "Altronix",
    "model": "Tango1B",
    "baseSubtype": "access-12v-power",
    "source": "https://www.altronix.com/products/tango1b",
    "imageSource": "https://www.altronix.com/images/products/tango1b/large/0.jpg",
    "photo": "/device-models/expanded-altronix-tango1b.jpg"
  },
  {
    "id": "suprema-bioentry-w3",
    "manufacturer": "Suprema",
    "model": "BioEntry W3",
    "baseSubtype": "biometric-reader",
    "source": "https://www.supremainc.com/en/hardware/ai-powered-facial-authentication-device-bioentry-w3.asp?iHARDWARE_NO=297",
    "imageSource": "https://docs.supremainc.com/en/assets/images/bioentryw3-a59f463cdf560a1dd5bc66474dc2a10c.png",
    "photo": "/device-models/expanded-suprema-bioentry-w3.jpg"
  },
  {
    "id": "suprema-biostation-3",
    "manufacturer": "Suprema",
    "model": "BioStation 3",
    "baseSubtype": "biometric-reader",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/biostation3-ccb6ba685851468f904f06c457ed7328.png",
    "photo": "/device-models/expanded-suprema-biostation-3.jpg"
  },
  {
    "id": "suprema-biostation-2a",
    "manufacturer": "Suprema",
    "model": "BioStation 2a",
    "baseSubtype": "biometric-reader",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/biostaion2a-3f79ae52ffdd9b5add29e506e77bc932.png",
    "photo": "/device-models/expanded-suprema-biostation-2a.jpg"
  },
  {
    "id": "suprema-biolite-n2",
    "manufacturer": "Suprema",
    "model": "BioLite N2",
    "baseSubtype": "biometric-reader",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/bioliten2-29c2bf11c4b5ae2d9e77f80df4b7dd91.png",
    "photo": "/device-models/expanded-suprema-biolite-n2.jpg"
  },
  {
    "id": "suprema-bioentry-w2",
    "manufacturer": "Suprema",
    "model": "BioEntry W2",
    "baseSubtype": "biometric-reader",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/bioentryw2-67f4936c97ec245da296a5799e2a5dc0.png",
    "photo": "/device-models/expanded-suprema-bioentry-w2.jpg"
  },
  {
    "id": "suprema-facestation-f2",
    "manufacturer": "Suprema",
    "model": "FaceStation F2",
    "baseSubtype": "biometric-reader",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/facestationf2-edb68fcdb6a5ebec64d14bbb259292d0.png",
    "photo": "/device-models/expanded-suprema-facestation-f2.jpg"
  },
  {
    "id": "suprema-xpass-2",
    "manufacturer": "Suprema",
    "model": "XPass 2",
    "baseSubtype": "wall-reader",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/xpass2-fd97addbc76e3ea51b0825f75f73f10b.png",
    "photo": "/device-models/expanded-suprema-xpass-2.jpg"
  },
  {
    "id": "suprema-xpass-d2",
    "manufacturer": "Suprema",
    "model": "XPass D2",
    "baseSubtype": "wall-reader",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/xpassd2-61439e57628d81bae02987d26bfcf93a.png",
    "photo": "/device-models/expanded-suprema-xpass-d2.jpg"
  },
  {
    "id": "suprema-corestation",
    "manufacturer": "Suprema",
    "model": "CoreStation",
    "baseSubtype": "intelligent-system-controller",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/corestation-e6d6a46edbc691453a84c2ec3faf9623.png",
    "photo": "/device-models/expanded-suprema-corestation.jpg"
  },
  {
    "id": "suprema-secure-i-o-2",
    "manufacturer": "Suprema",
    "model": "Secure I/O 2",
    "baseSubtype": "door-interface-module",
    "source": "https://docs.supremainc.com/en/",
    "imageSource": "https://docs.supremainc.com/en/assets/images/securemodule-e2cc8fd198c1fb387bf2d8a163230a6a.png",
    "photo": "/device-models/expanded-suprema-secure-i-o-2.jpg"
  },
  {
    "id": "aiphone-ix-rs-b",
    "manufacturer": "Aiphone",
    "model": "IX-RS-B",
    "baseSubtype": "master-station",
    "source": "https://www.aiphone.net/products/commercial-intercom/ix/components/",
    "imageSource": "https://www.aiphone.net/products/commercial-intercom/ix/components/images/img_ix_component_06.jpg",
    "photo": "/device-models/expanded-aiphone-ix-rs-b.jpg"
  },
  {
    "id": "aiphone-ix-rs-w",
    "manufacturer": "Aiphone",
    "model": "IX-RS-W",
    "baseSubtype": "master-station",
    "source": "https://www.aiphone.net/products/commercial-intercom/ix/components/",
    "imageSource": "https://www.aiphone.net/products/commercial-intercom/ix/components/images/img_ix_component_07.jpg",
    "photo": "/device-models/expanded-aiphone-ix-rs-w.jpg"
  },
  {
    "id": "aiphone-ix-dvf-ra",
    "manufacturer": "Aiphone",
    "model": "IX-DVF-RA",
    "baseSubtype": "video-door-station",
    "source": "https://www.aiphone.net/products/commercial-intercom/ix/components/",
    "imageSource": "https://www.aiphone.net/products/commercial-intercom/ix/components/images/img_ix_component_13.jpg",
    "photo": "/device-models/expanded-aiphone-ix-dvf-ra.jpg"
  },
  {
    "id": "aiphone-ix-dvf-2ra",
    "manufacturer": "Aiphone",
    "model": "IX-DVF-2RA",
    "baseSubtype": "video-door-station",
    "source": "https://www.aiphone.net/products/commercial-intercom/ix/components/",
    "imageSource": "https://www.aiphone.net/products/commercial-intercom/ix/components/images/img_ix_component_14.jpg",
    "photo": "/device-models/expanded-aiphone-ix-dvf-2ra.jpg"
  },
  {
    "id": "aiphone-ix-ssa",
    "manufacturer": "Aiphone",
    "model": "IX-SSA",
    "baseSubtype": "audio-door-station",
    "source": "https://www.aiphone.net/products/commercial-intercom/ix/components/",
    "imageSource": "https://www.aiphone.net/products/commercial-intercom/ix/components/images/img_ix_component_15.jpg",
    "photo": "/device-models/expanded-aiphone-ix-ssa.jpg"
  },
  {
    "id": "aiphone-ix-ss-2g",
    "manufacturer": "Aiphone",
    "model": "IX-SS-2G",
    "baseSubtype": "audio-door-station",
    "source": "https://www.aiphone.net/products/commercial-intercom/ix/components/",
    "imageSource": "https://www.aiphone.net/products/commercial-intercom/ix/components/images/img_ix_component_16.jpg",
    "photo": "/device-models/expanded-aiphone-ix-ss-2g.jpg"
  },
  {
    "id": "axis-a1710-b",
    "manufacturer": "Axis",
    "model": "A1710-B",
    "baseSubtype": "four-door-controller",
    "source": "https://www.axis.com/products/axis-a1710-b",
    "imageSource": "https://www.axis.com/sites/axis/files/2025-02/a1710b_wall_left_2502_Productimageswithcropping.png",
    "photo": "/device-models/expanded-axis-a1710-b.jpg"
  },
  {
    "id": "axis-p1488-le",
    "manufacturer": "Axis",
    "model": "P1488-LE",
    "baseSubtype": "bullet-camera",
    "source": "https://www.axis.com/products/axis-p1488-le",
    "imageSource": "https://www.axis.com/sites/axis/files/2025-08/p1488le_wall_angle_left_2505_Productimagewithcropping.png",
    "photo": "/device-models/expanded-axis-p1488-le.jpg"
  },
  {
    "id": "axis-q3548-lve",
    "manufacturer": "Axis",
    "model": "Q3548-LVE",
    "baseSubtype": "dome-camera",
    "source": "https://www.axis.com/products/axis-q3548-lve",
    "imageSource": "https://www.axis.com/sites/axis/files/2025-04/95268.png",
    "photo": "/device-models/expanded-axis-q3548-lve.jpg"
  },
  {
    "id": "optex-bxs-ram",
    "manufacturer": "Optex",
    "model": "BXS-RAM (W)",
    "baseSubtype": "wireless-pir",
    "source": "https://optexamerica.com/products/intrusion-detection/bxs-ram",
    "imageSource": "https://cdn.prod.website-files.com/67f908f283cfa9bab814a30b/691274289753616a29daaa82_BXS-R-1000.png",
    "photo": "/device-models/expanded-optex-bxs-ram.jpg",
    "disableFov": true
  },
  {
    "id": "optex-bxs-rami",
    "manufacturer": "Optex",
    "model": "BXS-RAMi",
    "baseSubtype": "wireless-pir",
    "source": "https://optexamerica.com/products/intrusion-detection/bxs-rami",
    "imageSource": "https://cdn.prod.website-files.com/67f908f283cfa9bab814a30b/691274289753616a29daaa82_BXS-R-1000.png",
    "photo": "/device-models/expanded-optex-bxs-rami.jpg",
    "disableFov": true
  },
  {
    "id": "genetec-cloud-link",
    "manufacturer": "Genetec",
    "model": "Synergis Cloud Link",
    "baseSubtype": "access-gateway",
    "source": "https://www.genetec.com/products/unified-security/synergis/cloud-link",
    "imageSource": "https://www.genetec.com/binaries/content/gallery/genetecweb/externalupload/photoproduct_synergis-cloud-link-g2_img_0302.png/photoproduct_synergis-cloud-link-g2_img_0302.png/genetecweb%3Asmall",
    "photo": "/device-models/expanded-genetec-cloud-link.jpg"
  },
  {
    "id": "genetec-sv-300e",
    "manufacturer": "Genetec",
    "model": "Streamvault SV-300E",
    "baseSubtype": "vms-server",
    "source": "https://www.genetec.com/products/unified-security/streamvault",
    "imageSource": "https://www.genetec.com/binaries/content/gallery/genetecweb/graphic-assets/photos/sv-300e-i5.png/sv-300e-i5.png/genetecweb%3Asmall",
    "photo": "/device-models/expanded-genetec-sv-300e.jpg"
  },
  {
    "id": "genetec-sharpv",
    "manufacturer": "Genetec",
    "model": "AutoVu SharpV",
    "baseSubtype": "lpr-camera",
    "source": "https://www.genetec.com/product-releases/sharpv-4g-lte-alpr",
    "imageSource": "https://www.genetec.com/binaries/content/gallery/genetecweb/product-releases/photoproduct_sharpv-highres.jpg/photoproduct_sharpv-highres.jpg/genetecweb%3Afeaturedsmall",
    "photo": "/device-models/expanded-genetec-sharpv.jpg"
  },
  {
    "id": "lenel-lnl-m2210",
    "manufacturer": "LenelS2",
    "model": "LNL-M2210",
    "baseSubtype": "single-door-controller",
    "source": "https://buildings.honeywell.com/us/en/products/by-category/access-control/control-panel-kits/m-series-access-controllers",
    "imageSource": "https://honeywell.scene7.com/is/image/Honeywell65/hon-ba-ac-lnl-m2210-board-straight-front-bcam0002",
    "photo": "/device-models/expanded-lenel-lnl-m2210.jpg"
  },
  {
    "id": "lenel-lnl-m2220",
    "manufacturer": "LenelS2",
    "model": "LNL-M2220",
    "baseSubtype": "two-door-controller",
    "source": "https://buildings.honeywell.com/us/en/products/by-category/access-control/control-panel-kits/m-series-access-controllers",
    "imageSource": "https://honeywell.scene7.com/is/image/Honeywell65/hon-ba-ac-lnl-m2220-board-r-angle-bcam0022",
    "photo": "/device-models/expanded-lenel-lnl-m2220.jpg"
  },
  {
    "id": "lenel-lnl-m3300",
    "manufacturer": "LenelS2",
    "model": "LNL-M3300",
    "baseSubtype": "intelligent-system-controller",
    "source": "https://buildings.honeywell.com/us/en/products/by-category/access-control/control-panel-kits/m-series-access-controllers",
    "imageSource": "https://honeywell.scene7.com/is/image/Honeywell65/hon-ba-security-ba-ac-lnl-m3300-board-straight-front-bcam0010",
    "photo": "/device-models/expanded-lenel-lnl-m3300.jpg"
  },
  {
    "id": "lenel-lnl-m4420",
    "manufacturer": "LenelS2",
    "model": "LNL-M4420",
    "baseSubtype": "intelligent-system-controller",
    "source": "https://buildings.honeywell.com/us/en/products/by-category/access-control/control-panel-kits/m-series-access-controllers",
    "imageSource": "https://honeywell.scene7.com/is/image/Honeywell65/hon-ba-security-ba-ac-lnl-m4420-board-straight-front-bcam0028",
    "photo": "/device-models/expanded-lenel-lnl-m4420.jpg"
  },
  {
    "id": "s2-netbox-vrx",
    "manufacturer": "LenelS2",
    "model": "NetBox VRx",
    "baseSubtype": "nvr",
    "source": "https://www.lenels2.com/en/security-products/netbox/nodes/",
    "imageSource": "https://honeywell.scene7.com/is/image/honeywell/hon-ba-lenels2-netbox-vrx-3x2",
    "photo": "/device-models/expanded-s2-netbox-vrx.jpg"
  },
  {
    "id": "s2-netbox-vrx-quatro",
    "manufacturer": "LenelS2",
    "model": "NetBox VRx Quatro",
    "baseSubtype": "nvr",
    "source": "https://www.lenels2.com/en/security-products/netbox/nodes/",
    "imageSource": "https://honeywell.scene7.com/is/image/honeywell/hon-ba-lenels2-netbox-vrx-quatro-3x2",
    "photo": "/device-models/expanded-s2-netbox-vrx-quatro.jpg"
  },
  {
    "id": "bosch-b9512g",
    "manufacturer": "Bosch",
    "model": "B9512G",
    "baseSubtype": "intrusion-panel-generic",
    "source": "https://commerce.keenfinity.tech/in/en/B9512G-Control-Panels/p/F.01U.416.973/",
    "imageSource": "https://resources.keenfinity.tech/public/images/xlarge/ProductPhoto_Web_all_18014421377862539.png",
    "photo": "/device-models/expanded-bosch-b9512g.jpg"
  },
  {
    "id": "bosch-b942",
    "manufacturer": "Bosch",
    "model": "B942",
    "baseSubtype": "dmp-keypad",
    "source": "https://commerce.keenfinity.tech/ca/en/B942-Touch-Screen-Keypad/p/F.01U.434.876/",
    "imageSource": "https://resources.keenfinity.tech/public/images/xlarge/ProductPhoto_Web_all_175244441611.jpg",
    "photo": "/device-models/expanded-bosch-b942.jpg"
  },
  {
    "id": "belden-rv6mjkuew-s1",
    "manufacturer": "Belden",
    "model": "RV6MJKUEW-S1",
    "baseSubtype": "cat6-jack",
    "source": "https://www.belden.com/products/connectors/copper-rj45-connectors/copper-rj45-jacks/revconnect-cat6plus-jacks"
  },
  {
    "id": "belden-rvamjkuew-s1",
    "manufacturer": "Belden",
    "model": "RVAMJKUEW-S1",
    "baseSubtype": "cat6a-jack",
    "source": "https://catalog.belden.com/index.cfm?event=pd&p=PF_REVConnect10GXJacks"
  },
  {
    "id": "legrand-wp3460wh",
    "manufacturer": "Legrand",
    "model": "WP3460WH",
    "baseSubtype": "cat6-jack",
    "source": "https://www.legrand.us/audio-visual/data-connectivity/keystone-inserts/cat-6-rj45-keystone-connector/p/wp3460wh",
    "imageSource": "https://resources.legrand.us/1280_IkJbQNyyzN14.jpg?1604981453",
    "photo": "/device-models/expanded-legrand-wp3460wh.jpg"
  },
  {
    "id": "legrand-wp346awh",
    "manufacturer": "Legrand",
    "model": "WP346AWH",
    "baseSubtype": "cat6a-jack",
    "source": "https://www.legrand.us/audio-visual/data-connectivity/keystone-inserts/cat-6a-quick-connect-rj45-keystone-insert-white/p/wp346awh",
    "imageSource": "https://resources.legrand.us/1280_AE35X02I3ln1.jpg?1604980899",
    "photo": "/device-models/expanded-legrand-wp346awh.jpg"
  },
  {
    "id": "siemon-z6a-p",
    "manufacturer": "Siemon",
    "model": "Z6A-P",
    "baseSubtype": "cat6a-jack",
    "source": "https://ecatalog.siemon.com/en/Copper/Outlets/Z-MAX-UTP-Outlets/PartView/Z6A-P"
  },
  {
    "id": "siemon-z6as-pnl-u48k",
    "manufacturer": "Siemon",
    "model": "Z6AS-PNL-U48K",
    "baseSubtype": "copper-patch-panel",
    "source": "https://ecatalog.siemon.com/en/Copper/Patch-Panels/Z-MAX-Shielded-Patch-Panels/PartView/Z6AS-PNL-U48K"
  },
  {
    "id": "tp-link-sg2210mp",
    "manufacturer": "TP-Link",
    "model": "SG2210MP",
    "baseSubtype": "poe-plus-switch",
    "source": "https://www.omadanetworks.com/us/business-networking/omada-switch-access/sg2210mp/",
    "imageSource": "https://static.tp-link.com/upload/image-line/SG2210MP_UN_5.26_overview_01_large_20260416054638p.jpg",
    "photo": "/device-models/expanded-tp-link-sg2210mp.jpg"
  },
  {
    "id": "tp-link-eap650",
    "manufacturer": "TP-Link",
    "model": "EAP650",
    "baseSubtype": "wap",
    "source": "https://www.omadanetworks.com/us/business-networking/omada-wifi-ceiling-mount/eap650/v1.20/",
    "imageSource": "https://static.tp-link.com/upload/image-line/overview_01_large_20241230033004a.jpg",
    "photo": "/device-models/expanded-tp-link-eap650.jpg"
  },
  {
    "id": "tp-link-eap650-desktop",
    "manufacturer": "TP-Link",
    "model": "EAP650-Desktop",
    "baseSubtype": "wap",
    "source": "https://www.omadanetworks.com/us/business-networking/omada-wifi-desktop/eap650-desktop/?app=tpplc",
    "imageSource": "https://static.tp-link.com/upload/image-line/EAP650-Desktop_UN_1.0_Overview_01_large_20251024085207l.jpg",
    "photo": "/device-models/expanded-tp-link-eap650-desktop.jpg"
  },
  {
    "id": "panduit-cj688tgwh",
    "manufacturer": "Panduit",
    "model": "CJ688TGWH",
    "baseSubtype": "cat6-jack",
    "source": "https://www.panduit.com/en/products/copper-systems/connectors/jack-modules/cj688tgwh.html"
  },
  {
    "id": "panduit-cj6x88tgwh",
    "manufacturer": "Panduit",
    "model": "CJ6X88TGWH",
    "baseSubtype": "cat6a-jack",
    "source": "https://www.panduit.com/en/products/copper-systems/connectors/jack-modules/cj6x88tgwh.html"
  },
  {
    "id": "leviton-6asjk-rw6",
    "manufacturer": "Leviton",
    "model": "6ASJK-RW6",
    "baseSubtype": "cat6a-jack",
    "source": "https://leviton.com/products/6asjk-rw6",
    "imageSource": "https://leviton.com/content/dam/leviton/network-solutions/product_images/6asjk/6ASJK-RW6_1000.jpg",
    "photo": "/device-models/expanded-leviton-6asjk-rw6.jpg"
  },
  {
    "id": "leviton-6110g-rw6",
    "manufacturer": "Leviton",
    "model": "6110G-RW6",
    "baseSubtype": "cat6a-jack",
    "source": "https://leviton.com/products/6110g-rw6",
    "imageSource": "https://leviton.com/content/dam/leviton/network-solutions/product_images/6110g/6110G-RW6-1000.jpg",
    "photo": "/device-models/expanded-leviton-6110g-rw6.jpg"
  },
  {
    "id": "altronix-al400ulx",
    "manufacturer": "Altronix",
    "model": "AL400ULX",
    "baseSubtype": "access-lock-power",
    "source": "https://altronix.com/products/AL400ULX",
    "imageSource": "https://altronix.com/images/products/al400ulx/large/0.jpg",
    "photo": "/device-models/expanded-altronix-al400ulx.jpg"
  },
  {
    "id": "altronix-netway4bt",
    "manufacturer": "Altronix",
    "model": "NetWay4BT",
    "baseSubtype": "poe-power",
    "source": "https://altronix.com/products/netway4bt",
    "imageSource": "https://altronix.com/images/products/netway4bt/large/0.jpg",
    "photo": "/device-models/expanded-altronix-netway4bt.jpg"
  },
  {
    "id": "hes-1500-series",
    "manufacturer": "HES",
    "model": "1500 Series",
    "baseSubtype": "mortise-strike",
    "source": "https://www.hesinnovations.com/en/products/electric-strikes/1500-series",
    "imageSource": "https://www.hesinnovations.com/content/dam/assa-abloy/americas/ems/hes/image/AADSS1190751.png",
    "photo": "/device-models/expanded-hes-1500-series.jpg"
  },
  {
    "id": "hes-1600-series",
    "manufacturer": "HES",
    "model": "1600 Series",
    "baseSubtype": "mortise-strike",
    "source": "https://www.hesinnovations.com/en/products/electric-strikes/1600-series",
    "imageSource": "https://www.hesinnovations.com/content/dam/assa-abloy/americas/ems/hes/image/AADSS1190763.jpg",
    "photo": "/device-models/expanded-hes-1600-series.jpg"
  },
  {
    "id": "hes-4500c-series",
    "manufacturer": "HES",
    "model": "4500C Series",
    "baseSubtype": "mortise-strike",
    "source": "https://www.hesinnovations.com/en/products/electric-strikes/4500c-series",
    "imageSource": "https://www.hesinnovations.com/content/dam/assa-abloy/americas/ems/hes/image/AADSS1190773.jpg",
    "photo": "/device-models/expanded-hes-4500c-series.jpg"
  },
  {
    "id": "dmp-1106",
    "manufacturer": "DMP",
    "model": "1106",
    "baseSubtype": "wireless-contact",
    "source": "https://buy.dmp.com/dmp/Shop?DSP=30100&IID=1106&PCR=1%3A100%3A10012%3A10119",
    "imageSource": "https://buy.dmp.com/dmp/images/medium/1106.jpg",
    "photo": "/device-models/expanded-dmp-1106.jpg"
  },
  {
    "id": "3xlogic-vx-8m-od-riaw",
    "manufacturer": "3xLOGIC",
    "model": "VX-8M-OD-RIAW",
    "baseSubtype": "dome-camera",
    "source": "https://3xlogic.com/product/visix-8mp-indooroutdoor-dome-remote-focus/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/VX_8M_OD_RIAW_margin.jpg-1.webp",
    "photo": "/device-models/expanded-3xlogic-vx-8m-od-riaw.jpg"
  },
  {
    "id": "3xlogic-vx-5m-b-riaw",
    "manufacturer": "3xLOGIC",
    "model": "VX-5M-B-RIAW",
    "baseSubtype": "bullet-camera",
    "source": "https://3xlogic.com/product/visix-5mp-outdoor-bullet-remote-focus-27-135mm/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/vx-5m-b-riaw_vx-5m20-b-riaw.jpg-2.webp",
    "photo": "/device-models/expanded-3xlogic-vx-5m-b-riaw.jpg"
  },
  {
    "id": "3xlogic-vx-5m28-md-iaw",
    "manufacturer": "3xLOGIC",
    "model": "VX-5M28-MD-IAW",
    "baseSubtype": "dome-camera",
    "source": "https://3xlogic.com/product/visix-5mp-fixed-28mm-lens-indooroutdoor-vandal-proof-mini-dome/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/vx-5m28-md-iw.jpg-2.webp",
    "photo": "/device-models/expanded-3xlogic-vx-5m28-md-iaw.jpg"
  },
  {
    "id": "3xlogic-vx-12m-360-iaw",
    "manufacturer": "3xLOGIC",
    "model": "VX-12M-360-IAW",
    "baseSubtype": "fisheye-camera",
    "source": "https://3xlogic.com/product/visix-12mp-outdoor-fisheye-camera/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/360-Fisheye-3x.jpg-1.webp",
    "photo": "/device-models/expanded-3xlogic-vx-12m-360-iaw.jpg"
  },
  {
    "id": "3xlogic-nvr-1u-8ch-4tb",
    "manufacturer": "3xLOGIC",
    "model": "NVR-1U-8CH-4TB",
    "baseSubtype": "nvr",
    "source": "https://3xlogic.com/product/vigil-1u-16ch-nvr-solution/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/NVR-1U.png-2.webp",
    "photo": "/device-models/expanded-3xlogic-nvr-1u-8ch-4tb.jpg"
  },
  {
    "id": "3xlogic-nvr-1u-8ch-14tb",
    "manufacturer": "3xLOGIC",
    "model": "NVR-1U-8CH-14TB",
    "baseSubtype": "nvr",
    "source": "https://3xlogic.com/product/vigil-1u-16ch-nvr-solution/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/NVR-1U.png-2.webp",
    "photo": "/device-models/expanded-3xlogic-nvr-1u-8ch-14tb.jpg"
  },
  {
    "id": "3xlogic-nvr-1u-8ch-18tb",
    "manufacturer": "3xLOGIC",
    "model": "NVR-1U-8CH-18TB",
    "baseSubtype": "nvr",
    "source": "https://3xlogic.com/product/vigil-1u-16ch-nvr-solution/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/NVR-1U.png-2.webp",
    "photo": "/device-models/expanded-3xlogic-nvr-1u-8ch-18tb.jpg"
  },
  {
    "id": "3xlogic-nvr-1u-8ch-win-4tb",
    "manufacturer": "3xLOGIC",
    "model": "NVR-1U-8CH-WIN-4TB",
    "baseSubtype": "nvr",
    "source": "https://3xlogic.com/product/vigil-1u-16ch-nvr-solution/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/NVR-1U.png-2.webp",
    "photo": "/device-models/expanded-3xlogic-nvr-1u-8ch-win-4tb.jpg"
  },
  {
    "id": "3xlogic-nvr-1u-8ch-win-14tb",
    "manufacturer": "3xLOGIC",
    "model": "NVR-1U-8CH-WIN-14TB",
    "baseSubtype": "nvr",
    "source": "https://3xlogic.com/product/vigil-1u-16ch-nvr-solution/",
    "photo": "/device-models/expanded-3xlogic-nvr-1u-8ch-win-4tb.jpg",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/NVR-1U.png-2.webp"
  },
  {
    "id": "3xlogic-nvr-1u-8ch-win-18tb",
    "manufacturer": "3xLOGIC",
    "model": "NVR-1U-8CH-WIN-18TB",
    "baseSubtype": "nvr",
    "source": "https://3xlogic.com/product/vigil-1u-16ch-nvr-solution/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/NVR-1U.png-2.webp",
    "photo": "/device-models/expanded-3xlogic-nvr-1u-8ch-win-18tb.jpg"
  },
  {
    "id": "3xlogic-nvr-2u-64ch-linux",
    "manufacturer": "3xLOGIC",
    "model": "NVR-2U-64CH-LINUX",
    "baseSubtype": "nvr",
    "source": "https://3xlogic.com/product/vigil-2u-series-linux-nvr-solution/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/NVR_2U_PDP.jpg-2.webp",
    "photo": "/device-models/expanded-3xlogic-nvr-2u-64ch-linux.jpg"
  },
  {
    "id": "3xlogic-nvr-2u-96ch-linux",
    "manufacturer": "3xLOGIC",
    "model": "NVR-2U-96CH-LINUX",
    "baseSubtype": "nvr",
    "source": "https://3xlogic.com/product/vigil-2u-series-linux-nvr-solution/",
    "imageSource": "https://3xlogic.com/wp-content/uploads/2026/02/NVR_2U_PDP.jpg-2.webp",
    "photo": "/device-models/expanded-3xlogic-nvr-2u-96ch-linux.jpg"
  },
  // Photo-less additions (Avigilon Alta, Verkada, Mercury MP) live in industry-products-extended.ts
  ...extendedIndustryProducts,
];
