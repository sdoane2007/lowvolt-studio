import test from "node:test";
import assert from "node:assert/strict";
import { buildDeviceReport } from "../app/lib/parts-report.ts";
const types = [{id:"camera",name:"Camera",system:"video",subtypes:[{id:"dome-camera",name:"Fixed Dome"}]},{id:"data",name:"Data / Network",system:"network",subtypes:[{id:"cat6",name:"Single Data Drop"}]}];
const systems = [{id:"video",name:"Video"},{id:"network",name:"Network"}];
test("report rows carry every name a part goes by so generic pricing still applies after a model is picked",()=>{
 const rows=buildDeviceReport([{id:"p",name:"Plan",mimeType:"image/png",layoutJson:JSON.stringify([{id:"a",typeId:"camera",subtypeId:"dome-camera",manufacturer:"Axis",model:"M3085-V"},{id:"b",typeId:"data",subtypeId:"cat6"}])}],"parts",types,systems);
 const cam=rows.find(r=>r.deviceType==="Camera");
 assert.equal(cam.device,"Camera"); assert.deepEqual(cam.deviceNames,["Fixed Dome","Camera"]);
 const plate=rows.find(r=>r.deviceType==="Wall Plate");
 assert.deepEqual(plate.deviceNames,["Single Data Wall Plate (1-port)","Wall Plate"]);
});
