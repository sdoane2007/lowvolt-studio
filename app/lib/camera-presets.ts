// Resolution and horizontal optical FOV transcribed from linked manufacturer sources.
// Never infer optical specifications from a family name or megapixel label.
export type CameraPreset = { width: number; height: number; minAngle: number; maxAngle: number; source: string; note?: string; view?: string };
export type CameraRecord = { presets: CameraPreset[]; note?: string; source?: string; status: 'verified' | 'requires-model' | 'requires-view' | 'unverified' };
export const cameraRecords: Record<string, CameraRecord> = {};
export const cameraKey = (manufacturer: string, model: string) => `${manufacturer.trim().toLowerCase()}|${model.trim().toLowerCase()}`;
function add(manufacturer: string, model: string, width: number, height: number, minAngle: number, maxAngle: number, source: string, note?: string, view?: string) {
  const key = cameraKey(manufacturer, model);
  const record = cameraRecords[key] ||= { status: 'verified', presets: [] };
  record.presets.push({ width, height, minAngle, maxAngle, source, note, view });
}
function axis(model: string, width: number, height: number, min: number, max: number, note?: string, view?: string) {
  add('Axis', model, width, height, min, max, `https://www.axis.com/products/axis-${model.toLowerCase()}/support`, note, view);
}
axis('P3265-LVE',1920,1080,36,100,'9 mm lens variant.','9 mm lens');
axis('P3268-LVE',3840,2160,53,100);
axis('P1468-LE',3840,2160,49,108);
axis('P3275-LVE',1920,1080,32,100,undefined,'10 mm lens');
axis('P3275-LVE',1920,1080,11,29.1,undefined,'29 mm tele lens');
axis('P3285-LVE',1920,1080,32,100,undefined,'10 mm lens');
axis('P3285-LVE',1920,1080,11,29.1,undefined,'29 mm tele lens');
axis('M3085-V',1920,1080,102,102);
axis('M3116-LVE',2688,1512,130,130);
axis('P3267-LVE',2592,1944,40,104);
axis('Q1806-LE',2880,1620,2.3,60);
axis('Q1808-LE',3712,2784,21,90,undefined,'12–48 mm wide lens');
axis('Q1808-LE',3712,2784,7,21,undefined,'50–150 mm tele lens');
axis('P1488-LE',3840,2160,46,114);
axis('Q3548-LVE',3840,2160,48.9,104);
axis('Q6075-E',1920,1080,2,65.1);
axis('Q6135-LE',1920,1080,2.4,58.3);
axis('Q6318-LE',3840,2160,2.3,58.5);
axis('P1465-LE-3',1920,1080,11,29);
axis('Q1700-LE',1920,1080,2.3,16);
axis('Q1800-LE',1920,1080,2.3,38);
function hanwha(model: string, width: number, height: number, min: number, max: number, sourceModel = model, note?: string, view?: string) {
  add('Hanwha Vision',model,width,height,min,max,`https://supportportal.hanwhavision.com/global/products/${sourceModel}-en`,note,view);
}
hanwha('QNV-C8083R',2592,1944,29,95);
hanwha('QNO-C8083R',2592,1944,29,95);
hanwha('XNV-C8083R',3328,1872,47,113);
hanwha('XNO-C9083R',3840,2160,47,113);
hanwha('QNE-C9013RL',3840,2160,108,108);
hanwha('XNP-C9310R',3840,2160,2.59,60.6);
hanwha('TNO-7180RLP',2048,1536,3.4,54.5);
hanwha('XNO-6120R/LPR',1920,1080,5.3,54.58,'XNO-6120R','XNO-6120R optical hardware; LPR software does not establish plate-read performance.');
function ipro(model: string, width: number, height: number, min: number, max: number, note?: string, view?: string) {
  add('i-PRO',model,width,height,min,max,`https://i-pro.com/products_and_solutions/en/surveillance/products/${model.toLowerCase()}`,note,view);
}
ipro('WV-U1542LA',2688,1520,44,103);
ipro('WV-S25500-V3LN',3072,1728,33,103,'16:9 recording mode.','16:9');
ipro('WV-S15700-V2LN',3840,2160,53,104);
ipro('WV-X15700-V2LN',3840,2160,53,104);
ipro('WV-U2532LA',1920,1080,42,97,undefined,'16:9');
ipro('WV-U2532LA',1600,1200,31,72,undefined,'4:3');
ipro('WV-U2542LA',2688,1520,43,100);
ipro('WV-X6533LN',1920,1080,1.9,66,undefined,'16:9 optical view');
ipro('WV-U2530LA',1920,1080,97,97,undefined,'16:9');
ipro('WV-U2530LA',1600,1200,71,71,undefined,'4:3');
ipro('WV-X25700-V2LN',3840,2160,52,101);
ipro('WV-X86531-Z2',1920,1080,3.7,77,'PTZ channel only; excludes the surrounding sensors.','PTZ channel');
ipro('WV-X86531-Z2',2560,1920,97,97,'One of four sensors, native 4:3 view. Excludes super-resolution and quad composites.','Single fixed sensor');
cameraRecords[cameraKey('i-PRO','WV-X15700-V2LN with AI-VMD')] = {
  ...cameraRecords[cameraKey('i-PRO','WV-X15700-V2LN')],
  note: 'Uses the WV-X15700-V2LN optical hardware. AI-VMD is motion detection; this preset does not establish LPR capability.',
};
add('Hanwha Vision','XNP-C6403RW',1920,1080,1.88,65.66,'https://hanwhavisionamerica.com/wp-content/uploads/dlm_uploads/2020/12/DataSheet_XNP-C6403RW_230508_EN.pdf');
hanwha('PNM-C16013RVQ',2592,1520,97,97,undefined,'One sensor only; do not use the combined 16MP resolution.','Single sensor');
add('Hanwha Vision','PNM-C7083RVD',1920,1080,56,107,'https://supportportal.hanwhavision.com/jp/products/PNM-C7083RVD-en','One sensor only.','Single sensor');
add('Hanwha Vision','PNM-C32083RVQ',3840,2160,56,109,'https://supportportal.hanwhavision.com/mea/products/PNM-C32083RVQ-en','One sensor only; do not use the combined 32MP resolution.','Single sensor');
axis('P3727-PLE',1920,1080,49,96,'One sensor in 4×1080p capture mode.','Single sensor');
cameraRecords[cameraKey('Axis','P3727-PLE')].presets[0].source='https://www.axis.com/dam/public/b8/1a/a2/datasheet-axis-p3727-ple-panoramic-camera-en-US-397879.pdf';
function march(model: string, width: number, height: number, min: number, max: number, source: string, note?: string, view?: string) {
  add('March Networks',model,width,height,min,max,source,note,view);
}
march('EL2 NanoDome',1920,1080,111,111,'https://www.marchnetworks.com/products/cameras/el-series/el2-nanodome/');
march('EL5 NanoDome',2880,1620,133,133,'https://www.marchnetworks.com/products/cameras/el-series/el5-nanodome/');
march('EL2 Bullet',1920,1080,32.2,111,'https://www.marchnetworks.com/products/cameras/el-series/el2-bullet/');
march('EL5 IR Dome',2880,1620,32.8,106,'https://shop.cie-group.com/files/MN_EL5%20Dome_DS_EN_10-2024.pdf','March Networks datasheet, distributor-hosted copy.','41513-101 motorized lens');
march('EL5 IR Dome',2880,1620,133,133,'https://shop.cie-group.com/files/MN_EL5%20Dome_DS_EN_10-2024.pdf','March Networks datasheet, distributor-hosted copy.','41512-101 fixed lens');
march('AI4 IR Dome',2560,1440,31.4,113,'https://shop.cie-group.com/files/MN_AI4_IR_Dome_DS_EN_07-2024.pdf','16:9 recording mode. March Networks datasheet, distributor-hosted copy.');
march('ME6 IR DuraBullet',3328,1872,47.5,115,'https://shop.cie-group.com/files/MN-ME6-IR-Durabullet-DS-EN-08-2024.pdf','March Networks datasheet, distributor-hosted copy.');
add('Axis','P3719-PLE',2560,1440,49,101,'https://www.imotionsecurite.com/pdf/axis/Axis-P3719PLE_fr.pdf','One sensor in 4×1440p mode. Axis datasheet, distributor-hosted copy.','Single sensor');

function manual(manufacturer: string, models: string[], status: CameraRecord['status'], note: string, source?: string) {
  for (const model of models) cameraRecords[cameraKey(manufacturer,model)] = {presets:[],status,note,source};
}
manual('Illustra',['Pro Gen4 2MP Mini-Dome','Pro Gen4 4MP Mini-Dome','Flex Gen4 Dome','Pro Gen4 4MP Bullet','Pro Gen4 8MP Bullet','Flex Gen4 Outdoor Dome','Essentials Gen4 Turret','Pro Gen4 2MP PTZ','Pro Gen4 4MP PTZ','Pro 12MP Fisheye','Flex 9MP Fisheye','Pro Gen4 Multi-Sensor 4x5MP','Pro Gen4 LPR Bullet','Pro Gen4 Mini-Dome','Pro Gen4 Bullet','Pro Gen4 PTZ'],'requires-model','This catalog entry names a product family. Use the exact camera part number, lens, and recording mode to enter resolution and horizontal FOV.');
manual('March Networks',['EL2 Fixed Dome','EL2 Motorized Dome','VA2 IR Dome','VA2 Indoor IR Dome','VA2 Indoor NanoDome','VA4 IR Dome','VA4 IR MicDome','VA4 Indoor IR Dome','ME6 IR Dome','ME8 IR Dome','AI4 IR DuraBullet','EL2 IR Bullet','EL5 IR Bullet','ME8 IR DuraBullet','VA2 IR MicroBullet','VA4 IR DuraBullet','ME3 Pendant IR PTZ 40x','SE2 Pendant PTZ 30x','SE2 Flush PTZ 30x'],'unverified','A matching resolution and horizontal FOV pair has not been verified. Enter specifications for the installed part number and lens.','https://www.marchnetworks.com/products/cameras/');
manual('March Networks',['LPR Bullet Camera'],'requires-model','Specify the exact LPR camera model and lens before entering optical settings.','https://www.marchnetworks.com/products/cameras/');
manual('Hanwha Vision',['XNE-C9083R'],'unverified','This exact model designation could not be verified. Check the installed camera label; do not substitute a similarly named model.');
const viewNote = 'Select a single rectilinear visible-light channel and enter its output resolution and horizontal FOV. Combined megapixels and 180°/360° coverage cannot be used in this preview.';
manual('Axis',['M4328-P','M4318-PLVE','Q6010-E'],'requires-view',viewNote);
manual('Hanwha Vision',['XNF-9013RV','PNF-9010RVM'],'requires-view',viewNote);
manual('i-PRO',['WV-S4576L','WV-X4573L','WV-S8543L'],'requires-view',viewNote);
manual('March Networks',['AI3 Counting Camera','AI12 360 Camera','VA5 IR 360 Camera','Oncam C-08 360 Camera','Oncam C-12 360 Camera','EL20 Adjustable Multi-Sensor Camera'],'requires-view',viewNote);
manual('Genetec',['AutoVu SharpV','AutoVu SharpZ3'],'requires-view','Specify the overview channel and installed lens. This visible-light preview cannot predict infrared plate capture or automatic plate-read performance.');
manual('Generic',['Dual-head / dual-sensor camera'],'requires-model','Enter the installed model and the resolution and horizontal FOV of one camera head.');
manual('Custom / Other',['Custom model'],'requires-model','Enter the installed camera’s recording resolution and horizontal FOV.');
export const cameraStatusLabels: Record<CameraRecord['status'], string> = { verified: 'Verified preset', 'requires-model': 'Exact model needed', 'requires-view': 'Channel settings needed', unverified: 'Manual specifications needed' };

manual('3xLOGIC',['VX-8M-OD-RIAW','VX-5M-B-RIAW','VX-5M28-MD-IAW'],'unverified','Select the installed lens and recording mode, then enter its resolution and horizontal field of view. Optical presets have not been verified for this model.','https://3xlogic.com/document-library/cameras-library/');
manual('3xLOGIC',['VX-12M-360-IAW'],'requires-view',viewNote,'https://3xlogic.com/product/visix-12mp-outdoor-fisheye-camera/');
