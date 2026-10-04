import { industryProducts } from "./industry-products";

export type DeviceSubtype = { id: string; name: string; photo: string; manufacturer?: string; model?: string; fov?: boolean; fovCount?: 1 | 2; angle?: number; range?: number };
export type DeviceType = { id: string; name: string; abbreviation: string; system: string; group: string; subtypes: DeviceSubtype[] };
export type ManufacturerOption = { manufacturer: string; models: string[] };

const photo = (id: string) => `/device-library/${id}.jpg`;
const modelPhoto = (id: string) => `/device-models/${id}.jpg`;
const subtype = (id: string, name: string, fov?: { angle: number; range: number }): DeviceSubtype => ({ id, name, photo: photo(id), ...(fov ? { fov: true, ...fov } : {}) });
const subtypeWithPhoto = (id: string, name: string, photoId: string, fov?: { angle: number; range: number }): DeviceSubtype => ({ id, name, photo: photo(photoId), ...(fov ? { fov: true, ...fov } : {}) });
const subtypeWithModelPhoto = (id: string, name: string, photoId: string): DeviceSubtype => ({ id, name, photo: modelPhoto(photoId) });
const dualFovSubtype = (id: string, name: string, photoId: string, fov: { angle: number; range: number }): DeviceSubtype => ({ id, name, photo: photo(photoId), fov: true, fovCount: 2, ...fov });

export const systems = [
  { id: "access", name: "Access" },
  { id: "video", name: "Video" },
  { id: "intrusion", name: "Intrusion" },
  { id: "fire", name: "Fire Alarm" },
  { id: "network", name: "Network" },
  { id: "power", name: "Power" },
  { id: "av", name: "AV / Paging" },
  { id: "specialty", name: "Specialty" },
] as const;

export const deviceTypes: DeviceType[] = [
  { id: "access-panel", name: "Access Control Panel", abbreviation: "ACP", system: "access", group: "Control Equipment", subtypes: [subtype("single-door-controller", "Single Door Controller"), subtypeWithPhoto("poe-door-controller", "PoE Single Door Controller", "single-door-controller"), subtype("two-door-controller", "Two Door Controller"), subtype("four-door-controller", "Multi-Door Controller"), subtypeWithPhoto("intelligent-system-controller", "Intelligent System Controller", "four-door-controller"), subtype("eight-door-controller", "Eight Door Controller Package"), subtype("hybrid-access-panel", "Hybrid Intrusion / Access Panel"), subtype("door-interface-module", "Door Interface Module"), subtypeWithPhoto("access-gateway", "Access Control Gateway", "door-interface-module")] },
  { id: "access-power", name: "Access Power Supply", abbreviation: "APS", system: "access", group: "Control Equipment", subtypes: [subtype("access-12v-power", "12VDC Power Supply"), subtype("access-24v-power", "24VDC Power Supply"), subtype("access-lock-power", "Lock Power Supply")] },
  { id: "workstation", name: "Operator Workstation", abbreviation: "WS", system: "access", group: "Control Equipment", subtypes: [subtype("desktop-workstation", "Desktop Workstation"), subtype("server-workstation", "Access Server")] },
  { id: "reader", name: "Card Reader", abbreviation: "CR", system: "access", group: "Readers & Credentials", subtypes: [subtype("mullion-reader", "Mullion Reader"), subtype("wall-reader", "Wall Reader"), subtype("reader-keypad", "Reader + Keypad"), subtype("biometric-reader", "Biometric Reader")] },
  { id: "dps", name: "Door / Gate Contact", abbreviation: "DPS", system: "access", group: "Door Monitoring", subtypes: [subtype("recessed-contact", "Recessed Door Contact"), subtype("surface-contact", "Surface Door Contact"), subtype("commercial-contact", "Commercial Contact"), subtype("overhead-contact", "Overhead Door Contact"), subtype("gate-contact", "Gate Contact"), subtype("high-security-contact", "High-Security Contact")] },
  { id: "strike", name: "Electric Strike", abbreviation: "ES", system: "access", group: "Door Hardware", subtypes: [subtype("mortise-strike", "Mortise / Cylindrical Strike"), subtype("rim-strike", "Rim Exit Strike"), subtype("fire-rated-strike", "Fire-Rated Strike")] },
  { id: "maglock", name: "Maglock", abbreviation: "ML", system: "access", group: "Door Hardware", subtypes: [subtype("single-maglock", "Single Maglock"), subtype("double-maglock", "Double Maglock")] },
  { id: "rex", name: "Request to Exit", abbreviation: "REX", system: "access", group: "Exit Devices", subtypes: [subtype("pir-rex", "PIR REX", { angle: 80, range: 12 }), subtype("touchless-rex", "Touchless REX", { angle: 45, range: 5 }), subtype("pushbutton-rex", "Push Button REX"), subtype("panic-rex", "Panic Hardware REX")] },
  { id: "door-release", name: "Door Release", abbreviation: "DR", system: "access", group: "Exit Devices", subtypes: [subtype("push-to-exit", "Push-to-Exit Button"), subtype("mushroom-release", "Emergency Release"), subtype("keyswitch", "Key Switch")] },
  { id: "door-wiring", name: "Door Wiring", abbreviation: "EPT", system: "access", group: "Door Hardware", subtypes: [subtypeWithModelPhoto("power-transfer", "Power Transfer", "access-securitron-cept")] },
  { id: "intercom", name: "Intercom / Door Station", abbreviation: "IC", system: "access", group: "Intercom", subtypes: [subtype("video-door-station", "Video Door Station"), subtype("audio-door-station", "Audio Door Station"), subtype("master-station", "Master Station")] },
  { id: "camera", name: "Camera", abbreviation: "CAM", system: "video", group: "Cameras", subtypes: [subtype("dome-camera", "Fixed Dome", { angle: 90, range: 50 }), subtype("bullet-camera", "Bullet", { angle: 70, range: 80 }), subtype("turret-camera", "Turret / Eyeball", { angle: 95, range: 50 }), subtype("ptz-camera", "PTZ", { angle: 60, range: 150 }), subtype("fisheye-camera", "Fisheye / 360", { angle: 360, range: 35 }), dualFovSubtype("dual-head-camera", "Dual-Head Camera", "dual-head-camera", { angle: 90, range: 60 }), subtype("multisensor-camera", "Multi-Sensor", { angle: 120, range: 60 }), subtype("lpr-camera", "LPR", { angle: 25, range: 120 }), subtype("thermal-camera", "Thermal", { angle: 45, range: 150 }), subtype("box-camera", "Box Camera", { angle: 55, range: 100 })] },
  { id: "video-recorder", name: "Recorder / Server", abbreviation: "NVR", system: "video", group: "Head End", subtypes: [subtype("nvr", "Network Video Recorder"), subtype("vms-server", "VMS Server"), subtype("analytics-server", "Analytics Server")] },
  { id: "video-workstation", name: "Video Workstation", abbreviation: "VWS", system: "video", group: "Head End", subtypes: [subtypeWithPhoto("video-client-workstation", "Operator Workstation", "desktop-workstation"), subtypeWithPhoto("video-wall-appliance", "Video Wall Appliance", "server-workstation")] },
  { id: "video-switch", name: "PoE Network Switch", abbreviation: "SW", system: "video", group: "Head End", subtypes: [subtype("poe-switch", "PoE Switch"), subtype("poe-plus-switch", "PoE+ / PoE++ Switch")] },
  { id: "intrusion-panel", name: "Intrusion Panel", abbreviation: "IP", system: "intrusion", group: "Control Equipment", subtypes: [subtype("dmp-panel", "DMP Intrusion Panel"), subtype("intrusion-panel-generic", "Intrusion Panel")] },
  { id: "intrusion-communicator", name: "Alarm Communicator", abbreviation: "COM", system: "intrusion", group: "Control Equipment", subtypes: [subtype("panel-cellular-communicator", "Panel Cellular Communicator"), subtype("universal-alarm-communicator", "Universal Alarm Communicator"), subtype("dual-path-communicator", "Network + Cellular Communicator")] },
  { id: "intrusion-keypad", name: "Keypad", abbreviation: "KP", system: "intrusion", group: "Control Equipment", subtypes: [subtypeWithPhoto("dmp-keypad", "Intrusion Keypad", "dmp-graphic-keypad-v2")] },
  { id: "intrusion-contact", name: "Door / Window Contact", abbreviation: "DC", system: "intrusion", group: "Perimeter Devices", subtypes: [subtype("hardwired-recessed", "Hardwired Recessed Contact"), subtype("hardwired-surface", "Hardwired Surface Contact"), subtype("wireless-contact", "Wireless Door / Window Contact"), subtype("overhead-intrusion-contact", "Overhead Door Contact")] },
  { id: "panic", name: "Panic / Hold-Up", abbreviation: "PAN", system: "intrusion", group: "Panic / Duress", subtypes: [subtype("fixed-panic", "Fixed Panic Button"), subtype("wireless-panic", "Wireless Panic Button"), subtype("foot-rail", "Teller / Foot-Rail Panic")] },
  { id: "motion", name: "Motion Detector", abbreviation: "MD", system: "intrusion", group: "Detection", subtypes: [subtype("wall-pir", "Hardwired Wall PIR", { angle: 100, range: 35 }), subtype("wireless-pir", "Wireless PIR", { angle: 100, range: 35 }), subtype("ceiling-360", "Ceiling 360 Motion", { angle: 360, range: 30 }), subtype("dual-tech", "Dual-Tech Motion", { angle: 90, range: 40 })] },
  { id: "glass", name: "Glass Break", abbreviation: "GB", system: "intrusion", group: "Detection", subtypes: [subtype("hardwired-glass", "Hardwired Glass Break"), subtype("wireless-glass", "Wireless Glass Break")] },
  { id: "perimeter-detection", name: "Perimeter Detection", abbreviation: "BEAM", system: "intrusion", group: "Detection", subtypes: [subtypeWithModelPhoto("photoelectric-beam", "Photoelectric Beam", "intrusion-optex-ax200tf")] },
  { id: "environmental", name: "Environmental Monitoring", abbreviation: "ENV", system: "intrusion", group: "Environmental", subtypes: [subtypeWithModelPhoto("water-leak-sensor", "Water Leak Sensor", "environment-winland-wb200")] },
  { id: "wireless-module", name: "Wireless Module", abbreviation: "WM", system: "intrusion", group: "Wireless", subtypes: [subtype("wireless-receiver", "Wireless Receiver"), subtype("wireless-repeater", "Wireless Repeater"), subtype("wireless-expander", "Wireless Zone Expander")] },
  { id: "hardwired-module", name: "Hardwired Module", abbreviation: "HM", system: "intrusion", group: "Hardwired", subtypes: [subtype("zone-expander", "Zone Expander"), subtype("relay-module", "Relay Module"), subtype("output-module", "Output Module")] },
  { id: "fire-panel", name: "Fire Alarm Control Panel", abbreviation: "FACP", system: "fire", group: "Control Equipment", subtypes: [subtype("fire-alarm-panel", "Addressable Fire Alarm Panel")] },
  { id: "fire-annunciator", name: "Fire Annunciator", abbreviation: "FAA", system: "fire", group: "Control Equipment", subtypes: [subtype("fire-annunciator", "Remote LCD Annunciator")] },
  { id: "fire-power", name: "Fire Power Supply", abbreviation: "NPS", system: "fire", group: "Control Equipment", subtypes: [subtype("fire-power-supply", "NAC Power Expander")] },
  { id: "fire-module", name: "Addressable Fire Module", abbreviation: "MOD", system: "fire", group: "Modules", subtypes: [subtype("fire-monitor-module", "Monitor Module"), subtype("fire-relay-module", "Relay Module"), subtype("fire-control-module", "Control / NAC Module")] },
  { id: "smoke", name: "Fire Detection", abbreviation: "SD", system: "fire", group: "Initiating Devices", subtypes: [subtype("photo-smoke", "Photoelectric Smoke"), subtype("heat", "Heat Detector"), subtype("duct-smoke", "Duct Smoke")] },
  { id: "fire-pull", name: "Manual Fire Station", abbreviation: "PS", system: "fire", group: "Initiating Devices", subtypes: [subtype("manual-pull-station", "Manual Pull Station")] },
  { id: "fire-notification", name: "Fire Notification", abbreviation: "NAC", system: "fire", group: "Notification Appliances", subtypes: [subtype("horn-strobe", "Horn Strobe"), subtype("speaker-strobe", "Speaker Strobe")] },
  { id: "fire-communicator", name: "Fire Communicator", abbreviation: "FCOM", system: "fire", group: "Communications", subtypes: [subtype("fire-communicator", "Cellular / IP Fire Communicator")] },
  { id: "sprinkler-monitoring", name: "Sprinkler Monitoring", abbreviation: "SPR", system: "fire", group: "Initiating Devices", subtypes: [subtypeWithModelPhoto("waterflow-switch", "Waterflow Switch", "fire-potter-vsr"), subtypeWithModelPhoto("tamper-switch", "Valve Tamper Switch", "fire-potter-osysu2")] },
  { id: "data", name: "Data / Network", abbreviation: "D", system: "network", group: "Data Drops", subtypes: [subtypeWithPhoto("cat6", "Single Data Drop", "single-data-drop-v2"), subtypeWithPhoto("dual-data-drop", "Dual Data Drop", "dual-data-drop-v2"), subtypeWithPhoto("quad-data-drop", "Quad Data Drop", "quad-data-drop-v2"), subtype("fiber", "Fiber Drop"), subtype("wap", "Wireless Access Point"), subtypeWithPhoto("switch", "Network Switch", "network-switch-cisco-cbs350")] },
  { id: "network-rack", name: "Network Rack / Cabinet", abbreviation: "RACK", system: "network", group: "Racks & Cabinets", subtypes: [subtypeWithModelPhoto("floor-rack-cabinet", "Floor Rack / Cabinet", "rack-floor-middle-atlantic-wrk-44-32"), subtypeWithModelPhoto("wall-rack-cabinet", "Wall-Mount Rack / Cabinet", "rack-wall-middle-atlantic-dwr-18-22"), subtypeWithModelPhoto("open-frame-rack", "Open-Frame Rack", "rack-open-chatsworth-55053-103")] },
  { id: "patch-panel", name: "Patch Panel", abbreviation: "PP", system: "network", group: "Copper & Fiber", subtypes: [subtypeWithModelPhoto("copper-patch-panel", "Copper Patch Panel", "patch-commscope-760237047")] },
  { id: "data-jack", name: "Data Jack", abbreviation: "J", system: "network", group: "Copper & Fiber", subtypes: [subtypeWithModelPhoto("cat6-jack", "Cat6 Jack", "jack-leviton-61110-rw6"), subtypeWithModelPhoto("cat6a-jack", "Cat6A Jack", "jack-leviton-6aujk-rw6")] },
  { id: "fiber-enclosure", name: "Fiber Enclosure", abbreviation: "FIB", system: "network", group: "Copper & Fiber", subtypes: [subtypeWithModelPhoto("rack-fiber-enclosure", "Rack-Mount Fiber Enclosure", "fiber-corning-cch-01u"), subtypeWithModelPhoto("wall-fiber-enclosure", "Wall-Mount Fiber Enclosure", "fiber-corning-sph-01p")] },
  { id: "fiber-splicing", name: "Fiber Splicing", abbreviation: "SPL", system: "network", group: "Copper & Fiber", subtypes: [subtypeWithModelPhoto("fiber-splice-cassette", "Fiber Splice Cassette", "fiber-corning-cch-cs")] },
  { id: "cable-management", name: "Cable Management", abbreviation: "CM", system: "network", group: "Racks & Cabinets", subtypes: [subtypeWithModelPhoto("horizontal-cable-manager", "Horizontal Cable Manager", "cable-horizontal-panduit-wmp1e"), subtypeWithModelPhoto("vertical-cable-manager", "Vertical Cable Manager", "cable-vertical-panduit-wmpv45e")] },
  { id: "rack-accessory", name: "Rack Accessory", abbreviation: "RA", system: "network", group: "Racks & Cabinets", subtypes: [subtypeWithModelPhoto("rack-shelf", "Rack Shelf", "shelf-middle-atlantic-u2v"), subtypeWithModelPhoto("rack-pdu", "Rack PDU", "pdu-apc-ap9562"), subtypeWithModelPhoto("rack-ups", "Rack UPS", "ups-apc-smt1500rm2u")] },
  { id: "network-interface", name: "Network Interface", abbreviation: "NET", system: "network", group: "Active Network", subtypes: [subtypeWithModelPhoto("poe-injector", "PoE Injector / Extender", "poe-altronix-netway1x"), subtypeWithModelPhoto("sfp-module", "SFP Optical Module", "sfp-cisco-glc-sx-mmd"), subtypeWithModelPhoto("media-converter", "Fiber Media Converter", "converter-transition-mge-psw-sfp-01"), subtypeWithModelPhoto("firewall-gateway", "Firewall / Gateway", "firewall-fortinet-fg-100f")] },
  { id: "cable-pathway", name: "Cable Pathway", abbreviation: "PATH", system: "network", group: "Pathways & Grounding", subtypes: [subtypeWithModelPhoto("cable-support", "J-Hook / Cable Support", "support-nvent-cat32hp"), subtypeWithModelPhoto("ladder-tray", "Ladder Tray / Runway", "tray-eaton-bline-sb17u12bfb"), subtypeWithModelPhoto("grounding-busbar", "Telecom Grounding Busbar", "grounding-chatsworth-10622-010")] },
  { id: "power-outlet", name: "Power Outlet", abbreviation: "PWR", system: "power", group: "Outlets", subtypes: [subtype("120v-standard-outlet", "120V Standard Outlet"), subtypeWithPhoto("120v-quad-outlet", "120V Quad Outlet", "120v-quad-outlet-v2"), subtype("220v-outlet", "220V Outlet")] },
  { id: "power", name: "Power Supply", abbreviation: "PS", system: "power", group: "Power Supplies", subtypes: [subtype("12v-power", "12VDC Power Supply"), subtype("24v-power", "24VDC Power Supply"), subtype("poe-power", "PoE / PoE+ Power")] },
  { id: "backup-power", name: "Backup Power", abbreviation: "BAT", system: "power", group: "Power Supplies", subtypes: [subtypeWithModelPhoto("sealed-battery", "Sealed Lead-Acid Battery", "power-powersonic-ps1270")] },
  { id: "transformer", name: "Transformer", abbreviation: "XFMR", system: "power", group: "Power Supplies", subtypes: [subtypeWithModelPhoto("plug-in-transformer", "Plug-In Transformer", "power-altronix-tp1640")] },
  { id: "surge-protection", name: "Surge Protection", abbreviation: "SPD", system: "power", group: "Protection", subtypes: [subtypeWithModelPhoto("surge-protector", "Surge Protector", "power-ditek-dtk-120hw")] },
  { id: "av-speaker", name: "Speaker", abbreviation: "SPK", system: "av", group: "Audio", subtypes: [subtypeWithModelPhoto("ceiling-speaker", "Ceiling Speaker", "speaker-qsys-ac-c6t"), subtypeWithModelPhoto("paging-horn", "Paging Horn", "speaker-atlasied-ap-15t")] },
  { id: "audio-processing", name: "Audio Processing", abbreviation: "DSP", system: "av", group: "Audio", subtypes: [subtypeWithModelPhoto("audio-dsp", "Audio DSP", "dsp-qsys-core-110f"), subtypeWithModelPhoto("network-amplifier", "Network Amplifier", "amp-qsys-cx-q-4k4")] },
  { id: "conferencing", name: "Conferencing", abbreviation: "MIC", system: "av", group: "Collaboration", subtypes: [subtypeWithModelPhoto("ceiling-microphone", "Ceiling Array Microphone", "mic-shure-mxa920")] },
  { id: "av-display", name: "Display", abbreviation: "DISP", system: "av", group: "Video", subtypes: [subtypeWithModelPhoto("commercial-display", "Commercial Display", "display-samsung-qm55c")] },
  { id: "nurse-call", name: "Nurse Call", abbreviation: "NC", system: "specialty", group: "Healthcare Communications", subtypes: [subtypeWithModelPhoto("nurse-call-master", "Nurse Call Master Station", "nursecall-tektone-nc404ts")] },
  { id: "public-safety-radio", name: "Public Safety Radio", abbreviation: "BDA", system: "specialty", group: "Emergency Communications", subtypes: [subtypeWithModelPhoto("bda-repeater", "BDA / Public Safety Repeater", "bda-adrf-psr-78-8527")] },
];

const subtypeLookup = new Map<string, { type: DeviceType; subtype: DeviceSubtype }>();

export function findDeviceSubtype(subtypeId: string) {
  const resolvedSubtypeId = subtypeId === "intrusion-keypad-generic" ? "dmp-keypad" : subtypeId;
  const cached = subtypeLookup.get(resolvedSubtypeId);
  if (cached) return cached;
  for (const type of deviceTypes) {
    const subtype = type.subtypes.find((item) => item.id === resolvedSubtypeId);
    if (subtype) { const result = { type, subtype }; subtypeLookup.set(resolvedSubtypeId, result); return result; }
  }
  return null;
}

const genericProducts: ManufacturerOption[] = [
  { manufacturer: "Generic", models: ["Standard device"] },
  { manufacturer: "Custom / Other", models: ["Custom model"] },
];

const genetecAccessGatewayModels = ["Synergis Cloud Link", "Synergis Cloud Link 312", "Cloud Link Roadrunner", "Axis A1210 Powered by Genetec", "Axis A1610 Powered by Genetec", "Axis A1710 Powered by Genetec", "Axis A1810 Powered by Genetec"];
const genetecRecorderModels = ["Streamvault SV-300E", "Streamvault 4000 Series", "Streamvault SV-7000EX", "Streamvault SVR-300A", "Streamvault SVR-301AR", "Streamvault SVR-500A"];
const genetecLprModels = ["AutoVu SharpV", "AutoVu SharpZ3"];
const infiniasDoorControllerModels = ["EIDC+", "S-EIDC32"];
const infiniasModuleModels = ["S-IO32-RM High-Density I/O", "S-ECTRL-PLUS-16 Elevator Control", "S-ENGAGE-GATEWAY"];
const infiniasReaderModels = ["R-MEXIT-CHAR Exit Reader", "R-MPADW-CHAR Wiegand Keypad", "R-MPKW-CHAR-AH Proximity Reader + Keypad"];
const infiniasServerModels = ["INF-1U-SVR", "INF-2UB-SVR"];
const lenelS2ControllerModels = ["LNL-X2210", "LNL-X2220", "LNL-X3300", "LNL-X4420", "LNL-M2210", "LNL-M2220", "LNL-M3300", "LNL-M4420", "MicroNode Plus", "Network Node", "Network Node VRx"];
const lenelS2ModuleModels = ["LNL-1324E", "LNL-1320-S3", "LNL-1300-S3", "LNL-1200-S3", "LNL-1100-S3"];
const lenelS2ReaderModels = ["BlueDiamond Mini-Mullion Multi-Tech Reader", "BlueDiamond Mullion Multi-Tech Reader", "BlueDiamond Single-Gang Keypad Reader"];
const lenelS2ServerModels = ["OnGuard Access Server", "NetBox", "NetBox Extreme", "NetBox Enterprise", "NetBox Virtual Machine"];
const lenelS2RecorderModels = ["NVR Turn-key Video Appliance", "NetVR", "VRx", "NetBox VRx Quatro"];
const marchDomeModels = ["AI4 IR Dome", "EL2 Fixed Dome", "EL2 Motorized Dome", "EL2 NanoDome", "EL5 IR Dome", "EL5 NanoDome", "VA2 IR Dome", "VA2 Indoor IR Dome", "VA2 Indoor NanoDome", "VA4 IR Dome", "VA4 IR MicDome", "VA4 Indoor IR Dome", "ME6 IR Dome", "ME8 IR Dome"];
const marchBulletModels = ["AI4 IR DuraBullet", "EL2 Bullet", "EL2 IR Bullet", "EL5 IR Bullet", "ME6 IR DuraBullet", "ME8 IR DuraBullet", "VA2 IR MicroBullet", "VA4 IR DuraBullet"];
const marchPtzModels = ["ME3 Pendant IR PTZ 40x", "SE2 Pendant PTZ 30x", "SE2 Flush PTZ 30x"];
const marchFisheyeModels = ["AI3 Counting Camera", "AI12 360 Camera", "VA5 IR 360 Camera", "Oncam C-08 360 Camera", "Oncam C-12 360 Camera"];
const marchMultisensorModels = ["EL20 Adjustable Multi-Sensor Camera"];
const marchRecorderModels = ["X-Series All-IP Recorder", "X-Series Hybrid Recorder", "EL Series All-IP Recorder", "8000 Series Hybrid NVR", "Command Recording Server", "RideSafe Series"];

const manufacturerCatalog: Record<string, ManufacturerOption[]> = {
  "access-panel": [
    { manufacturer: "DSX", models: ["DSX-1022", "DSX-1042", "DSX-1043", "DSX-1044", "DSX-1048PKG"] },
    { manufacturer: "DMP", models: ["XR150", "XR550", "734 Access Control Module", "734N Network Access Module"] },
    { manufacturer: "Mercury", models: ["LP1502", "LP2500", "LP4502", "MR52"] },
  ],
  "poe-door-controller": [
    { manufacturer: "INFINIAS", models: infiniasDoorControllerModels },
  ],
  "intelligent-system-controller": [
    { manufacturer: "LenelS2", models: lenelS2ControllerModels },
  ],
  "access-gateway": [
    { manufacturer: "Genetec", models: genetecAccessGatewayModels },
  ],
  "eight-door-controller": [
    { manufacturer: "DSX", models: ["DSX-1048PKG"] },
  ],
  "door-interface-module": [
    { manufacturer: "DMP", models: ["734 Access Control Module", "734N Network Access Module", "734N-POE Module"] },
    { manufacturer: "DSX", models: ["DSX-1042", "DSX-1043", "DSX-1044"] },
    { manufacturer: "Mercury", models: ["MR50", "MR52", "MR62e"] },
    { manufacturer: "INFINIAS", models: infiniasModuleModels },
    { manufacturer: "LenelS2", models: lenelS2ModuleModels },
  ],
  "reader": [
    { manufacturer: "HID", models: ["Signo 20", "Signo 20K", "Signo 40", "Signo 40K", "Signo Biometric Reader 25B"] },
    { manufacturer: "DMP", models: ["1134 Wireless Wiegand Module", "ProxKey II Reader", "SR3 Bluetooth Reader"] },
    { manufacturer: "WaveLynx", models: ["Ethos ET10", "Ethos ET20", "Ethos ET25"] },
    { manufacturer: "INFINIAS", models: infiniasReaderModels },
    { manufacturer: "LenelS2", models: lenelS2ReaderModels },
  ],
  "strike": [
    { manufacturer: "HES", models: ["5000C", "5200C", "9400", "9600", "1006CAS"] },
    { manufacturer: "Von Duprin", models: ["6211", "6223", "6300"] },
    { manufacturer: "Adams Rite", models: ["7400", "7430", "7800"] },
  ],
  "maglock": [
    { manufacturer: "Securitron", models: ["M32", "M62", "M680E", "M680BD"] },
    { manufacturer: "Schlage", models: ["M420P", "M490P"] },
    { manufacturer: "RCI", models: ["8310", "8320"] },
  ],
  "dps": [
    { manufacturer: "GRI", models: ["180-12", "184-12", "4700-A", "2500"] },
    { manufacturer: "Sentrol", models: ["1078C", "1085T", "2202AU-L", "2507A-L"] },
    { manufacturer: "DMP", models: ["1106 Universal Transmitter", "1122 PIR Door Contact"] },
  ],
  "rex": [
    { manufacturer: "Bosch", models: ["DS160", "DS161"] },
    { manufacturer: "Optex", models: ["OA-AXIS II", "HX-40RAM"] },
    { manufacturer: "Securitron", models: ["XMS", "TSH", "PB2"] },
  ],
  "intercom": [
    { manufacturer: "Aiphone", models: ["IX-DV", "IX-DVF", "IXG-DM7-HID", "IX-MV7-HB"] },
    { manufacturer: "Axis", models: ["I8016-LVE", "I8116-E", "A8207-VE Mk II"] },
    { manufacturer: "2N", models: ["IP Verso", "IP Style", "IP Force"] },
  ],
  "dome-camera": [
    { manufacturer: "Axis", models: ["P3265-LVE", "P3275-LVE", "P3268-LVE", "M3085-V"] },
    { manufacturer: "Hanwha Vision", models: ["QNV-C8083R", "XNV-C8083R", "PNM-C7083RVD"] },
    { manufacturer: "i-PRO", models: ["WV-U2530LA", "WV-S25500-V3LN", "WV-X25700-V2LN"] },
    { manufacturer: "Illustra", models: ["Pro Gen4 2MP Mini-Dome", "Pro Gen4 4MP Mini-Dome", "Flex Gen4 Dome"] },
    { manufacturer: "March Networks", models: marchDomeModels },
  ],
  "bullet-camera": [
    { manufacturer: "Axis", models: ["P1468-LE", "Q1806-LE", "Q1808-LE"] },
    { manufacturer: "Hanwha Vision", models: ["QNO-C8083R", "XNO-C9083R", "TNO-7180RLP"] },
    { manufacturer: "i-PRO", models: ["WV-U1542LA", "WV-S15700-V2LN", "WV-X15700-V2LN"] },
    { manufacturer: "Illustra", models: ["Pro Gen4 4MP Bullet", "Pro Gen4 8MP Bullet"] },
    { manufacturer: "March Networks", models: marchBulletModels },
  ],
  "turret-camera": [
    { manufacturer: "Axis", models: ["M3116-LVE", "P3267-LVE"] },
    { manufacturer: "Hanwha Vision", models: ["QNE-C9013RL", "XNE-C9083R"] },
    { manufacturer: "i-PRO", models: ["WV-U2532LA", "WV-U2542LA"] },
    { manufacturer: "Illustra", models: ["Flex Gen4 Outdoor Dome", "Essentials Gen4 Turret"] },
  ],
  "ptz-camera": [
    { manufacturer: "Axis", models: ["Q6075-E", "Q6135-LE", "Q6318-LE"] },
    { manufacturer: "Hanwha Vision", models: ["XNP-C6403RW", "XNP-C9310R"] },
    { manufacturer: "i-PRO", models: ["WV-X6533LN", "WV-X86531-Z2"] },
    { manufacturer: "Illustra", models: ["Pro Gen4 2MP PTZ", "Pro Gen4 4MP PTZ"] },
    { manufacturer: "March Networks", models: marchPtzModels },
  ],
  "fisheye-camera": [
    { manufacturer: "Axis", models: ["M4328-P", "M4318-PLVE"] },
    { manufacturer: "Hanwha Vision", models: ["XNF-9013RV", "PNF-9010RVM"] },
    { manufacturer: "i-PRO", models: ["WV-S4576L", "WV-X4573L"] },
    { manufacturer: "Illustra", models: ["Pro 12MP Fisheye", "Flex 9MP Fisheye"] },
    { manufacturer: "March Networks", models: marchFisheyeModels },
  ],
  "multisensor-camera": [
    { manufacturer: "Axis", models: ["P3719-PLE", "P3727-PLE", "Q6010-E"] },
    { manufacturer: "Hanwha Vision", models: ["PNM-C16013RVQ", "PNM-C32083RVQ"] },
    { manufacturer: "i-PRO", models: ["WV-S8543L", "WV-X86531-Z2"] },
    { manufacturer: "Illustra", models: ["Pro Gen4 Multi-Sensor 4x5MP"] },
    { manufacturer: "March Networks", models: marchMultisensorModels },
  ],
  "dual-head-camera": [
    { manufacturer: "Generic", models: ["Dual-head / dual-sensor camera"] },
    { manufacturer: "Custom / Other", models: ["Custom model"] },
  ],
  "lpr-camera": [
    { manufacturer: "Axis", models: ["P1465-LE-3", "Q1700-LE", "Q1800-LE"] },
    { manufacturer: "Hanwha Vision", models: ["TNO-7180RLP", "XNO-6120R/LPR"] },
    { manufacturer: "i-PRO", models: ["WV-X15700-V2LN with AI-VMD", "WV-S15700-V2LN"] },
    { manufacturer: "Illustra", models: ["Pro Gen4 LPR Bullet"] },
    { manufacturer: "March Networks", models: ["LPR Bullet Camera"] },
    { manufacturer: "Genetec", models: genetecLprModels },
  ],
  "video-recorder": [
    { manufacturer: "exacqVision", models: ["A-Series", "Z-Series", "Q-Series", "G-Series Micro"] },
    { manufacturer: "March Networks", models: marchRecorderModels },
    { manufacturer: "Genetec", models: genetecRecorderModels },
    { manufacturer: "LenelS2", models: lenelS2RecorderModels },
    { manufacturer: "Axis", models: ["S2212", "S2224", "S3008", "S3016"] },
    { manufacturer: "Hanwha Vision", models: ["PRN-1605B2", "PRN-3205B2", "XRN-1620B2"] },
  ],
  "video-workstation": [
    { manufacturer: "Genetec", models: ["Streamvault SVW-100E"] },
    { manufacturer: "March Networks", models: ["Command Client Workstation", "Video Wall Monitor"] },
    { manufacturer: "LenelS2", models: ["Magic Monitor Workstation", "OnGuard Client Workstation"] },
  ],
  "intrusion-panel": [
    { manufacturer: "DMP", models: ["XR150", "XR550", "XT75", "XTLplus"] },
    { manufacturer: "Bosch", models: ["B6512", "B8512G", "B9512G"] },
    { manufacturer: "Honeywell", models: ["VISTA-128BPT", "VISTA-250BPT"] },
  ],
  "panel-cellular-communicator": [
    { manufacturer: "DMP", models: ["263LTE-A/381-2", "263LTE-V/381-2", "263LTE-2/381-2", "263LTE-FIRSTNET", "265LTE-A", "265LTE-V"] },
  ],
  "universal-alarm-communicator": [
    { manufacturer: "DMP", models: ["CellCom-2", "CellComEX", "PowerCom-2"] },
  ],
  "dual-path-communicator": [
    { manufacturer: "DMP", models: ["DualComN-2", "DualComW-2", "DualComWZ"] },
  ],
  "intrusion-keypad": [
    { manufacturer: "DMP", models: ["7063", "7073", "7800 Series", "7873 Graphic Touchscreen"] },
    { manufacturer: "Bosch", models: ["B915", "B920", "B942"] },
  ],
  "hardwired-module": [
    { manufacturer: "DMP", models: ["714", "714-8", "716", "711", "734 Access Control Module"] },
    { manufacturer: "Bosch", models: ["B208", "B308", "B600"] },
  ],
  "wireless-module": [
    { manufacturer: "DMP", models: ["1100XH", "1100X", "1100R", "1100T"] },
    { manufacturer: "Bosch", models: ["B810", "B820", "RADION Repeater"] },
  ],
  "smoke": [
    { manufacturer: "Fire-Lite", models: ["SD365", "SD365T", "H365", "D355PL"] },
    { manufacturer: "System Sensor", models: ["FSP-951", "FSP-951T", "FST-951", "DNR"] },
    { manufacturer: "Notifier", models: ["FSP-951", "FSP-951T", "FST-951"] },
  ],
  "fire-alarm-panel": [
    { manufacturer: "Fire-Lite", models: ["ES-50X", "ES-200X", "ES-1000X", "MS-9050UD", "MS-9200UDLS", "MS-9600UDLS"] },
    { manufacturer: "Notifier", models: ["NFS-320", "NFS2-640", "NFS2-3030"] },
    { manufacturer: "Silent Knight", models: ["6700", "6808", "6820"] },
  ],
  "fire-annunciator": [
    { manufacturer: "Fire-Lite", models: ["ANN-80", "ANN-100", "ANN-S/PG", "LCD-80F"] },
    { manufacturer: "Notifier", models: ["FDU-80", "LCD2-80", "LCD-160"] },
  ],
  "fire-power-supply": [
    { manufacturer: "Fire-Lite", models: ["FCPS-24FS6", "FCPS-24FS8"] },
    { manufacturer: "System Sensor", models: ["HPFF8", "HPFF12"] },
    { manufacturer: "Altronix", models: ["AL802ULADA", "AL1002ULADA"] },
  ],
  "fire-monitor-module": [
    { manufacturer: "Fire-Lite", models: ["MMF-300", "MMF-301", "MDF-300", "MMF-302-6"] },
  ],
  "fire-relay-module": [
    { manufacturer: "Fire-Lite", models: ["CRF-300", "CRF-300-6"] },
  ],
  "fire-control-module": [
    { manufacturer: "Fire-Lite", models: ["CMF-300", "CMF-300-6"] },
  ],
  "manual-pull-station": [
    { manufacturer: "Fire-Lite", models: ["BG-12LX", "BG-12L", "W-BG12LX"] },
    { manufacturer: "System Sensor", models: ["SPS-D", "SPS-D-SW"] },
  ],
  "horn-strobe": [
    { manufacturer: "System Sensor", models: ["P2RLED", "P2WLED", "PC2RLED", "PC2WLED"] },
  ],
  "speaker-strobe": [
    { manufacturer: "System Sensor", models: ["SPSRLED", "SPSWLED", "SPSCRL", "SPSCWL"] },
  ],
  "fire-communicator": [
    { manufacturer: "DMP", models: ["DualComNF-2", "DualComNF-FN", "PowerComF-2", "PowerComF-FN"] },
    { manufacturer: "Fire-Lite", models: ["IPOTS-COM", "CELL-MOD"] },
  ],
  "data": [
    { manufacturer: "CommScope", models: ["CAT6 Data Drop", "CAT6A Data Drop", "Fiber Drop"] },
    { manufacturer: "Panduit", models: ["Mini-Com CAT6", "Mini-Com CAT6A", "OptiCam Fiber"] },
  ],
  "cat6": [
    { manufacturer: "Panduit", models: ["CFP1WH + CJ688TGWH", "NK1FWH + NK6X88MWH"] },
    { manufacturer: "Leviton", models: ["41080-1WP + Atlas-X1 CAT6", "QuickPort 1-Port CAT6"] },
    { manufacturer: "CommScope", models: ["M101SMB + CAT6 Jack", "SYSTIMAX 1-Port CAT6"] },
  ],
  "dual-data-drop": [
    { manufacturer: "Panduit", models: ["CFP2WH + 2× CJ688TGWH", "NK2FWH + 2× NK6X88MWH"] },
    { manufacturer: "Leviton", models: ["41080-2WP + 2× Atlas-X1 CAT6", "QuickPort 2-Port CAT6"] },
    { manufacturer: "CommScope", models: ["M102SMB + 2× CAT6 Jack", "SYSTIMAX 2-Port CAT6"] },
  ],
  "quad-data-drop": [
    { manufacturer: "Panduit", models: ["CFP4WH + 4× CJ688TGWH", "NK4FWH + 4× NK6X88MWH"] },
    { manufacturer: "Leviton", models: ["41080-4WP + 4× Atlas-X1 CAT6", "QuickPort 4-Port CAT6"] },
    { manufacturer: "CommScope", models: ["M104SMB + 4× CAT6 Jack", "SYSTIMAX 4-Port CAT6"] },
  ],
  "switch": [
    { manufacturer: "Cisco", models: ["CBS350-24P-4G", "CBS350-48FP-4G"] },
    { manufacturer: "Ubiquiti", models: ["USW-Pro-24-PoE", "USW-Pro-48-PoE"] },
    { manufacturer: "Axis", models: ["D8208-R", "D8248", "T8504-R"] },
  ],
  "video-switch": [
    { manufacturer: "Axis", models: ["D8208-R", "D8248", "T8504-R"] },
    { manufacturer: "Cisco", models: ["CBS350-24P-4G", "CBS350-48FP-4G"] },
    { manufacturer: "Ubiquiti", models: ["USW-Pro-24-PoE", "USW-Pro-48-PoE"] },
  ],
  "floor-rack-cabinet": [
    { manufacturer: "Middle Atlantic", models: ["WRK-44-32"] },
    { manufacturer: "Tripp Lite", models: ["SR42UB"] },
  ],
  "wall-rack-cabinet": [
    { manufacturer: "Middle Atlantic", models: ["DWR-18-22"] },
    { manufacturer: "Tripp Lite", models: ["SRW18US"] },
  ],
  "open-frame-rack": [
    { manufacturer: "Chatsworth", models: ["55053-103"] },
    { manufacturer: "Tripp Lite", models: ["SR4POST"] },
  ],
  "cat6-jack": [{ manufacturer: "Leviton", models: ["61110-RW6"] }],
  "cat6a-jack": [{ manufacturer: "Leviton", models: ["6AUJK-RW6"] }],
  "copper-patch-panel": [
    { manufacturer: "CommScope", models: ["760237047"] },
    { manufacturer: "Leviton", models: ["49255-H24"] },
  ],
  "rack-fiber-enclosure": [
    { manufacturer: "Corning", models: ["CCH-01U"] },
    { manufacturer: "Panduit", models: ["FCE1UA"] },
  ],
  "wall-fiber-enclosure": [
    { manufacturer: "Corning", models: ["SPH-01P"] },
  ],
  "horizontal-cable-manager": [
    { manufacturer: "Panduit", models: ["WMP1E"] },
  ],
  "vertical-cable-manager": [
    { manufacturer: "Panduit", models: ["WMPV45E"] },
  ],
  "rack-pdu": [
    { manufacturer: "APC", models: ["AP9562"] },
    { manufacturer: "Middle Atlantic", models: ["PD-915R"] },
    { manufacturer: "Tripp Lite", models: ["PDU1230"] },
  ],
  "rack-ups": [
    { manufacturer: "APC", models: ["SMT1500RM2U"] },
    { manufacturer: "Tripp Lite", models: ["SMART1500LCD"] },
  ],
  "rack-shelf": [
    { manufacturer: "Middle Atlantic", models: ["U2V", "UFA-14.5"] },
    { manufacturer: "StarTech", models: ["CABSHELF22V"] },
  ],
  "poe-injector": [
    { manufacturer: "Altronix", models: ["NetWay1X"] },
  ],
  "sfp-module": [
    { manufacturer: "Cisco", models: ["GLC-SX-MMD"] },
    { manufacturer: "Ubiquiti", models: ["UACC-OM-MM-1G-D-2"] },
  ],
  "media-converter": [
    { manufacturer: "Transition Networks", models: ["M/GE-PSW-SFP-01"] },
  ],
  "firewall-gateway": [
    { manufacturer: "Fortinet", models: ["FortiGate 100F"] },
    { manufacturer: "SonicWall", models: ["TZ470"] },
  ],
  "cable-support": [
    { manufacturer: "nVent CADDY", models: ["CAT32HP"] },
    { manufacturer: "Panduit", models: ["JP2DW-L20"] },
  ],
  "ladder-tray": [
    { manufacturer: "Eaton B-Line", models: ["SB17U12BFB"] },
  ],
  "grounding-busbar": [
    { manufacturer: "Chatsworth", models: ["10622-010"] },
    { manufacturer: "Panduit", models: ["UGB2/0-414-12"] },
  ],
  "power": [
    { manufacturer: "Altronix", models: ["AL600ULX", "AL1024ULX", "TROVE2", "NetWay"] },
    { manufacturer: "LifeSafety Power", models: ["FPO75", "FPO150", "FPO250"] },
  ],
  "120v-standard-outlet": [
    { manufacturer: "Leviton", models: ["5320-W 15A Duplex", "T5320-W Tamper-Resistant Duplex", "5262-W 15A Specification Grade"] },
    { manufacturer: "Hubbell", models: ["HBL5262W 15A Duplex", "BR15WHI 15A Duplex"] },
  ],
  "120v-quad-outlet": [
    { manufacturer: "Leviton", models: ["2× 5320-W + 80716-W Plate", "2× T5320-W + 80716-W Plate"] },
    { manufacturer: "Hubbell", models: ["2× HBL5262W + NP8W Plate", "2× BR15WHI + P8W Plate"] },
  ],
  "220v-outlet": [
    { manufacturer: "Leviton", models: ["5821-W 20A 250V NEMA 6-20R", "5461-W 20A 250V NEMA 6-20R"] },
    { manufacturer: "Hubbell", models: ["HBL5461W 20A 250V NEMA 6-20R", "HBL5462W 20A 250V Duplex"] },
  ],
  "access-power": [
    { manufacturer: "Altronix", models: ["AL600ULACM", "AL1024ULACM", "TROVE2", "T2MK7F8"] },
    { manufacturer: "LifeSafety Power", models: ["FPO75-E1", "FPO150-E2", "FPO250-E4"] },
  ],
  "camera": [
    { manufacturer: "Axis", models: ["P3265-LVE", "P1468-LE", "Q6075-E", "M4328-P"] },
    { manufacturer: "Hanwha Vision", models: ["XNV-C8083R", "XNO-C9083R", "XNP-C6403RW", "XNF-9013RV"] },
    { manufacturer: "i-PRO", models: ["WV-S25500-V3LN", "WV-S15700-V2LN", "WV-X6533LN", "WV-S4576L"] },
    { manufacturer: "Illustra", models: ["Pro Gen4 Mini-Dome", "Pro Gen4 Bullet", "Pro Gen4 PTZ", "Pro 12MP Fisheye"] },
  ],
  "workstation": [
    { manufacturer: "Dell", models: ["Precision 3680", "Precision 5860", "PowerEdge R360"] },
    { manufacturer: "HP", models: ["Z2 G9", "Z4 G5", "ProLiant DL360"] },
    { manufacturer: "Lenovo", models: ["ThinkStation P3", "ThinkStation P5", "ThinkSystem SR630"] },
    { manufacturer: "INFINIAS", models: infiniasServerModels },
    { manufacturer: "LenelS2", models: lenelS2ServerModels },
  ],
  "door-release": [
    { manufacturer: "Securitron", models: ["PB2", "PB3", "EEB2", "XMS"] },
    { manufacturer: "Camden", models: ["CM-30", "CM-45", "CM-7536VR"] },
    { manufacturer: "RCI", models: ["909", "910TC", "917"] },
  ],
  "intrusion-contact": [
    { manufacturer: "DMP", models: ["1106", "1101", "1102"] },
    { manufacturer: "GRI", models: ["180-12", "184-12", "2500", "4700-A"] },
    { manufacturer: "Sentrol", models: ["1078C", "1085T", "2202AU-L"] },
  ],
  "panic": [
    { manufacturer: "DMP", models: ["1142 Two-Button Hold-Up", "1144 Four-Button Key Fob"] },
    { manufacturer: "Honeywell", models: ["269R", "270R", "5869"] },
    { manufacturer: "Potter", models: ["HUB-2", "HUB-M"] },
  ],
  "motion": [
    { manufacturer: "DMP", models: ["1122", "1126", "1127C"] },
    { manufacturer: "Bosch", models: ["ISC-BDL2-WP12G", "DS936", "OD850"] },
    { manufacturer: "Honeywell", models: ["IS335", "DT8035", "997"] },
  ],
  "glass": [
    { manufacturer: "DMP", models: ["1127W", "1135"] },
    { manufacturer: "Bosch", models: ["DS1101i", "DS1102i"] },
    { manufacturer: "Honeywell", models: ["FG-1625", "5853"] },
  ],
  "power-transfer": [
    { manufacturer: "Securitron", models: ["CEPT"] },
  ],
  "photoelectric-beam": [
    { manufacturer: "Optex", models: ["AX-200TF"] },
  ],
  "water-leak-sensor": [
    { manufacturer: "Winland", models: ["WB200"] },
  ],
  "waterflow-switch": [
    { manufacturer: "Potter", models: ["VSR"] },
  ],
  "tamper-switch": [
    { manufacturer: "Potter", models: ["OSYSU-2"] },
  ],
  "fiber-splice-cassette": [
    { manufacturer: "Corning", models: ["CCH-CS"] },
  ],
  "sealed-battery": [
    { manufacturer: "Power-Sonic", models: ["PS-1270"] },
  ],
  "plug-in-transformer": [
    { manufacturer: "Altronix", models: ["TP1640"] },
  ],
  "surge-protector": [
    { manufacturer: "DITEK", models: ["DTK-120HW"] },
  ],
  "ceiling-speaker": [
    { manufacturer: "Q-SYS", models: ["AC-C6T"] },
  ],
  "paging-horn": [
    { manufacturer: "AtlasIED", models: ["AP-15T"] },
  ],
  "audio-dsp": [
    { manufacturer: "Q-SYS", models: ["Core 110f"] },
  ],
  "network-amplifier": [
    { manufacturer: "Q-SYS", models: ["CX-Q 4K4"] },
  ],
  "ceiling-microphone": [
    { manufacturer: "Shure", models: ["MXA920"] },
  ],
  "commercial-display": [
    { manufacturer: "Samsung", models: ["QM55C"] },
  ],
  "nurse-call-master": [
    { manufacturer: "TekTone", models: ["NC404TS"] },
  ],
  "bda-repeater": [
    { manufacturer: "ADRF", models: ["PSR-78-8527"] },
  ],
};

const productPhoto = (manufacturer: string, model: string) => `${manufacturer}\u001f${model}`;

const modelPhotoCatalog: Record<string, string> = {
  [productPhoto("Middle Atlantic", "WRK-44-32")]: modelPhoto("rack-floor-middle-atlantic-wrk-44-32"),
  [productPhoto("Tripp Lite", "SR42UB")]: modelPhoto("rack-floor-tripplite-sr42ub"),
  [productPhoto("Middle Atlantic", "DWR-18-22")]: modelPhoto("rack-wall-middle-atlantic-dwr-18-22"),
  [productPhoto("Tripp Lite", "SRW18US")]: modelPhoto("rack-wall-tripplite-srw18us"),
  [productPhoto("Chatsworth", "55053-103")]: modelPhoto("rack-open-chatsworth-55053-103"),
  [productPhoto("Tripp Lite", "SR4POST")]: modelPhoto("rack-open-tripplite-sr4post"),
  [productPhoto("CommScope", "760237047")]: modelPhoto("patch-commscope-760237047"),
  [productPhoto("Leviton", "61110-RW6")]: modelPhoto("jack-leviton-61110-rw6"),
  [productPhoto("Leviton", "6AUJK-RW6")]: modelPhoto("jack-leviton-6aujk-rw6"),
  [productPhoto("Leviton", "49255-H24")]: modelPhoto("patch-leviton-49255-h24"),
  [productPhoto("Corning", "CCH-01U")]: modelPhoto("fiber-corning-cch-01u"),
  [productPhoto("Panduit", "FCE1UA")]: modelPhoto("fiber-panduit-fce1ua"),
  [productPhoto("Corning", "SPH-01P")]: modelPhoto("fiber-corning-sph-01p"),
  [productPhoto("Panduit", "WMP1E")]: modelPhoto("cable-horizontal-panduit-wmp1e"),
  [productPhoto("Panduit", "WMPV45E")]: modelPhoto("cable-vertical-panduit-wmpv45e"),
  [productPhoto("APC", "AP9562")]: modelPhoto("pdu-apc-ap9562"),
  [productPhoto("Middle Atlantic", "PD-915R")]: modelPhoto("pdu-middle-atlantic-pd-915r"),
  [productPhoto("Tripp Lite", "PDU1230")]: modelPhoto("pdu-tripplite-pdu1230"),
  [productPhoto("APC", "SMT1500RM2U")]: modelPhoto("ups-apc-smt1500rm2u"),
  [productPhoto("Tripp Lite", "SMART1500LCD")]: modelPhoto("ups-tripplite-smart1500lcd"),
  [productPhoto("Middle Atlantic", "U2V")]: modelPhoto("shelf-middle-atlantic-u2v"),
  [productPhoto("Middle Atlantic", "UFA-14.5")]: modelPhoto("shelf-middle-atlantic-ufa-14-5"),
  [productPhoto("StarTech", "CABSHELF22V")]: modelPhoto("shelf-startech-cabshelf22v"),
  [productPhoto("Altronix", "NetWay1X")]: modelPhoto("poe-altronix-netway1x"),
  [productPhoto("Cisco", "GLC-SX-MMD")]: modelPhoto("sfp-cisco-glc-sx-mmd"),
  [productPhoto("Ubiquiti", "UACC-OM-MM-1G-D-2")]: modelPhoto("sfp-ubiquiti-uacc-om-mm-1g-d-2"),
  [productPhoto("Transition Networks", "M/GE-PSW-SFP-01")]: modelPhoto("converter-transition-mge-psw-sfp-01"),
  [productPhoto("Fortinet", "FortiGate 100F")]: modelPhoto("firewall-fortinet-fg-100f"),
  [productPhoto("SonicWall", "TZ470")]: modelPhoto("firewall-sonicwall-tz470"),
  [productPhoto("nVent CADDY", "CAT32HP")]: modelPhoto("support-nvent-cat32hp"),
  [productPhoto("Panduit", "JP2DW-L20")]: modelPhoto("support-panduit-jp2dw-l20"),
  [productPhoto("Eaton B-Line", "SB17U12BFB")]: modelPhoto("tray-eaton-bline-sb17u12bfb"),
  [productPhoto("Chatsworth", "10622-010")]: modelPhoto("grounding-chatsworth-10622-010"),
  [productPhoto("Panduit", "UGB2/0-414-12")]: modelPhoto("grounding-panduit-ugb2-0-414-12"),
  [productPhoto("Ubiquiti", "USW-Pro-24-PoE")]: modelPhoto("switch-ubiquiti-usw-pro-24-poe"),
  [productPhoto("Axis", "P3275-LVE")]: modelPhoto("axis-p3275-lve"),
  [productPhoto("Fire-Lite", "ES-1000X")]: modelPhoto("firelite-es-1000x"),
  [productPhoto("Cisco", "CBS350-24P-4G")]: photo("network-switch-cisco-cbs350"),
  [productPhoto("Cisco", "CBS350-48FP-4G")]: photo("network-switch-cisco-cbs350"),
  [productPhoto("DMP", "XR550")]: "/devices/dmp-xr550.jpg",
  [productPhoto("DMP", "734 Access Control Module")]: "/devices/dmp-734.jpg",
  [productPhoto("DMP", "734N Network Access Module")]: "/devices/dmp-734.jpg",
  [productPhoto("DMP", "734N-POE Module")]: "/devices/dmp-734.jpg",
  [productPhoto("DMP", "7063")]: photo("intrusion-keypad-dmp-7063"),
  [productPhoto("DSX", "DSX-1048PKG")]: photo("eight-door-controller"),
  [productPhoto("exacqVision", "A-Series")]: "/devices/exacq-a-series.jpg",
  [productPhoto("March Networks", "ME6 Series")]: "/devices/march-me6.jpg",
  [productPhoto("Illustra", "Pro Gen4 2MP Mini-Dome")]: "/devices/illustra-mini-dome.jpg",
  [productPhoto("Illustra", "Pro Gen4 4MP Mini-Dome")]: "/devices/illustra-mini-dome.jpg",
  [productPhoto("Illustra", "Flex Gen4 Dome")]: "/devices/illustra-mini-dome.jpg",
  [productPhoto("Securitron", "CEPT")]: modelPhoto("access-securitron-cept"),
  [productPhoto("Optex", "AX-200TF")]: modelPhoto("intrusion-optex-ax200tf"),
  [productPhoto("Winland", "WB200")]: modelPhoto("environment-winland-wb200"),
  [productPhoto("Potter", "VSR")]: modelPhoto("fire-potter-vsr"),
  [productPhoto("Potter", "OSYSU-2")]: modelPhoto("fire-potter-osysu2"),
  [productPhoto("Corning", "CCH-CS")]: modelPhoto("fiber-corning-cch-cs"),
  [productPhoto("Power-Sonic", "PS-1270")]: modelPhoto("power-powersonic-ps1270"),
  [productPhoto("Altronix", "TP1640")]: modelPhoto("power-altronix-tp1640"),
  [productPhoto("DITEK", "DTK-120HW")]: modelPhoto("power-ditek-dtk-120hw"),
  [productPhoto("Q-SYS", "AC-C6T")]: modelPhoto("speaker-qsys-ac-c6t"),
  [productPhoto("AtlasIED", "AP-15T")]: modelPhoto("speaker-atlasied-ap-15t"),
  [productPhoto("Q-SYS", "Core 110f")]: modelPhoto("dsp-qsys-core-110f"),
  [productPhoto("Q-SYS", "CX-Q 4K4")]: modelPhoto("amp-qsys-cx-q-4k4"),
  [productPhoto("Shure", "MXA920")]: modelPhoto("mic-shure-mxa920"),
  [productPhoto("Samsung", "QM55C")]: modelPhoto("display-samsung-qm55c"),
  [productPhoto("TekTone", "NC404TS")]: modelPhoto("nursecall-tektone-nc404ts"),
  [productPhoto("ADRF", "PSR-78-8527")]: modelPhoto("bda-adrf-psr-78-8527"),
};

function assignModelPhotos(manufacturer: string, models: string[], image: string) {
  for (const model of models) modelPhotoCatalog[productPhoto(manufacturer, model)] = image;
}

assignModelPhotos("Genetec", genetecAccessGatewayModels, photo("door-interface-module"));
assignModelPhotos("Genetec", genetecRecorderModels, photo("vms-server"));
assignModelPhotos("Genetec", genetecLprModels, photo("lpr-camera"));
assignModelPhotos("Genetec", ["Streamvault SVW-100E"], photo("desktop-workstation"));
assignModelPhotos("INFINIAS", infiniasDoorControllerModels, photo("single-door-controller"));
assignModelPhotos("INFINIAS", infiniasModuleModels, photo("door-interface-module"));
assignModelPhotos("INFINIAS", infiniasReaderModels, photo("reader-keypad"));
assignModelPhotos("INFINIAS", infiniasServerModels, photo("server-workstation"));
assignModelPhotos("LenelS2", lenelS2ControllerModels, photo("four-door-controller"));
assignModelPhotos("LenelS2", lenelS2ModuleModels, photo("door-interface-module"));
assignModelPhotos("LenelS2", lenelS2ReaderModels, photo("wall-reader"));
assignModelPhotos("LenelS2", lenelS2ServerModels, photo("server-workstation"));
assignModelPhotos("LenelS2", lenelS2RecorderModels, photo("nvr"));
assignModelPhotos("LenelS2", ["Magic Monitor Workstation", "OnGuard Client Workstation"], photo("desktop-workstation"));
assignModelPhotos("March Networks", marchDomeModels, "/devices/march-me6.jpg");
assignModelPhotos("March Networks", marchBulletModels, photo("bullet-camera"));
assignModelPhotos("March Networks", marchPtzModels, photo("ptz-camera"));
assignModelPhotos("March Networks", marchFisheyeModels, photo("fisheye-camera"));
assignModelPhotos("March Networks", marchMultisensorModels, photo("multisensor-camera"));
assignModelPhotos("March Networks", marchRecorderModels, photo("nvr"));
assignModelPhotos("March Networks", ["LPR Bullet Camera"], photo("lpr-camera"));
assignModelPhotos("March Networks", ["Command Client Workstation", "Video Wall Monitor"], photo("desktop-workstation"));
modelPhotoCatalog[productPhoto("March Networks", "ME6 Series")] = photo("nvr");

// Preserve generic device IDs and saved layouts while adding photographed model tiles.
for (const product of industryProducts) {
  const catalog = findDeviceSubtype(product.baseSubtype);
  if (!catalog) throw new Error(`Unknown industry product category: ${product.baseSubtype}`);
  const { type, subtype: base } = catalog;
  const id = `product-${product.id}`;
  // Models without a verified product photo remain selectable on the generic device.
  if (product.photo) {
    type.subtypes.push({ ...base, id, name: `${product.manufacturer} ${product.model}`, photo: product.photo, manufacturer: product.manufacturer, model: product.model, ...(product.disableFov ? { fov: false } : {}) });
    manufacturerCatalog[id] = [{ manufacturer: product.manufacturer, models: [product.model] }];
    modelPhotoCatalog[productPhoto(product.manufacturer, product.model)] = product.photo;
  }
  // Also offer the model when editing a generic device of the matching category.
  const options = (manufacturerCatalog[product.baseSubtype] ||= (manufacturerCatalog[type.id] || genericProducts).map((entry) => ({ ...entry, models: [...entry.models] })));
  const manufacturer = options.find((entry) => entry.manufacturer === product.manufacturer);
  if (manufacturer) { if (!manufacturer.models.includes(product.model)) manufacturer.models.push(product.model); }
  else options.push({ manufacturer: product.manufacturer, models: [product.model] });
}

export function productsForDevice(typeId: string, subtypeId: string): ManufacturerOption[] {
  return manufacturerCatalog[subtypeId] || manufacturerCatalog[typeId] || genericProducts;
}

// Keep product-specific IDs in the full catalog for saved prints and packages.
// New placements start with a device category, then select manufacturer/model.
export const libraryDeviceTypes: DeviceType[] = deviceTypes.map((type) => ({
  ...type,
  subtypes: type.subtypes.filter((subtype) => !subtype.manufacturer && !subtype.model && subtype.id !== "dmp-panel"),
})).filter((type) => type.subtypes.length > 0);

export function productPhotoForDevice(subtypeId: string, manufacturer: string, model: string) {
  return modelPhotoCatalog[productPhoto(manufacturer, model)] || findDeviceSubtype(subtypeId)?.subtype.photo || "/brand/lowvolt-studio-app-icon.png";
}

export const catalogModelCount = new Set(
  Object.values(manufacturerCatalog).flatMap((manufacturers) => manufacturers.flatMap((entry) => entry.models.map((model) => `${entry.manufacturer}:${model}`))),
).size;
