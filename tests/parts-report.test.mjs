import test from "node:test";
import assert from "node:assert/strict";
import { buildDeviceReport } from "../app/lib/parts-report.ts";
const types = [{id:"reader",name:"Card Reader",system:"access",subtypes:[{id:"wall-reader",name:"Wall Reader"},{id:"product-hid",name:"HID Signo 20",manufacturer:"HID",model:"Signo 20"}]}];
const systems = [{id:"access",name:"Access"}];
const device = (id, extra={}) => ({id,typeId:"reader",subtypeId:"wall-reader",manufacturer:"HID",model:"Signo 20",label:id,...extra});
const report = (placements, doors=[], mode="parts") => buildDeviceReport([{id:"print",name:"Floor plan",mimeType:"application/pdf",layoutJson:JSON.stringify({placements,doorPackages:doors})}],mode,types,systems);
test("same part selected using different icons merges while edited specifications remain accurate",()=>{
 const rows=report([device("a"),device("b",{subtypeId:"product-hid",manufacturer:" hid ",model:"signo 20"}),device("c",{subtypeId:"product-hid",manufacturer:"Other",model:"Model B"})]);
 assert.equal(rows.length,2); assert.equal(rows.find(r=>r.manufacturer==="HID").count,2);
 const changed=rows.find(r=>r.manufacturer==="Other"); assert.equal(changed.model,"Model B"); assert.equal(changed.device,"Card Reader");
});
test("hidden package members count once and package icons are not extra parts",()=>{
 const a=device("a",{doorPackageId:"door"});
 const rows=report([a,a,device("b",{doorPackageId:"door"})],[{id:"door",label:"D-01",name:"Entry",displayMode:"package",locationName:"Lobby"}],"door");
 assert.equal(rows.length,1); assert.equal(rows[0].count,2); assert.match(rows[0].group,/D-01.*Entry.*Lobby/);
});
test("page and package identity isolate repeated names and unassigned devices remain visible",()=>{
 const rows=report([device("a",{doorPackageId:"d1"}),device("b",{pageNumber:2,doorPackageId:"d2"}),device("c",{pageNumber:2})],[{id:"d1",name:"Entry",label:"D-01"},{id:"d2",name:"Entry",label:"D-01",pageNumber:2}],"door");
 assert.equal(rows.length,3); assert.equal(rows.reduce((n,r)=>n+r.count,0),3); assert.equal(new Set(rows.map(r=>r.groupKey)).size,3);
});
test("device location overrides door location; missing locations and part numbers are explicit",()=>{
 const rows=report([device("a",{doorPackageId:"d",locationName:"Room 102"}),device("b",{doorPackageId:"d"}),device("c",{manufacturer:"",model:""})],[{id:"d",locationName:"Lobby"}],"location");
 assert.equal(rows.length,3); assert.ok(rows.some(r=>r.group.includes("Room 102"))); assert.ok(rows.some(r=>r.group.includes("Lobby"))); assert.ok(rows.some(r=>r.group.includes("Location not specified")&&r.model==="Not specified"));
});
test("legacy layouts and custom names are supported",()=>{
 const rows=buildDeviceReport([{id:"p",name:"Old print",mimeType:"image/png",layoutJson:JSON.stringify([device("old"),{id:"custom",typeId:"custom",customName:"Special sensor"}])}],"parts",types,systems);
 assert.equal(rows.reduce((n,r)=>n+r.count,0),2); assert.ok(rows.some(r=>r.device==="Special sensor"));
});
test("print grouping isolates duplicate names and device IDs while totaling all pages and packages",()=>{
 const prints=[
  {id:"original",name:"Floor plan",mimeType:"application/pdf",layoutJson:JSON.stringify({placements:[device("a",{doorPackageId:"d"}),device("b",{pageNumber:2})],doorPackages:[{id:"d",displayMode:"package"}]})},
  {id:"copy",name:"Floor plan",mimeType:"application/pdf",layoutJson:JSON.stringify({placements:[device("a",{doorPackageId:"d"})],doorPackages:[{id:"d",displayMode:"package"}]})},
 ];
 const rows=buildDeviceReport(prints,"print",types,systems);
 assert.equal(rows.length,2);assert.equal(new Set(rows.map(r=>r.groupKey)).size,2);
 assert.equal(rows.find(r=>r.sheets[0].id==="original").count,2);
 assert.equal(rows.find(r=>r.sheets[0].id==="copy").count,1);
 assert.ok(rows.every(r=>r.sheets.length===1));
 assert.equal(buildDeviceReport(prints,"parts",types,systems)[0].count,3);
});
test("patch-panel and jack quantities count as parts, including copied layouts",()=>{
 const catalog=[...types,{id:"patch-panel",name:"Patch Panel",system:"access",subtypes:[{id:"panel",name:"Panel"}]},{id:"data-jack",name:"Data Jack",system:"access",subtypes:[{id:"jack",name:"Jack"}]}];
 const prints=[{id:"p",name:"Plan",mimeType:"image/png",layoutJson:JSON.stringify([{id:"p1",typeId:"patch-panel",subtypeId:"panel",quantity:2},{id:"j1",typeId:"data-jack",subtypeId:"jack",quantity:48}])}];
 const rows=buildDeviceReport(prints,"print",catalog,systems);
 assert.equal(rows.find(r=>r.deviceType==="Patch Panel").count,2);assert.equal(rows.find(r=>r.deviceType==="Data Jack").count,48);
});
const dataTypes = [{id:"data", name:"Data / Network", system:"network", subtypes:[{id:"cat6",name:"Single Data Drop"},{id:"dual-data-drop",name:"Dual Data Drop"},{id:"quad-data-drop",name:"Quad Data Drop"},{id:"wap",name:"Wireless Access Point"},{id:"fiber",name:"Fiber Drop"}]}];
const dataSystems = [{id:"network",name:"Network"}];
const drop = (id, subtypeId, extra={}) => ({id,typeId:"data",subtypeId,label:id,locationName:"Office 101",...extra});
const dataPrint = placements => ({id:"data-plan",name:"Data Plan",mimeType:"application/pdf",layoutJson:JSON.stringify({placements,doorPackages:[{id:"door",pageNumber:2,label:"DR-01",locationName:"Lobby",displayMode:"package"}]})});
for (const grouping of ["parts","print","location","door"]) test(`matching wall plates stay attached to drop locations: ${grouping}`,()=>{
 const single=drop("D-01","cat6");
 const rows=buildDeviceReport([dataPrint([single,single,drop("D-02","dual-data-drop",{pageNumber:2,doorPackageId:"door",locationName:"",manufacturer:"Leviton",model:"Example"}),drop("D-03","quad-data-drop"),drop("D-04","quad-data-drop"),drop("AP-01","wap"),drop("F-01","fiber")])],grouping,dataTypes,dataSystems);
 const plates=rows.filter(r=>r.deviceType==="Wall Plate");
 assert.equal(plates.length,3);
 assert.equal(plates.find(r=>r.device==="Single Data Wall Plate (1-port)").count,1);
 const dual=plates.find(r=>r.device==="Dual Data Wall Plate (2-port)");
 assert.equal(dual.count,1);assert.match(dual.sheets[0].labels[0],/Page 2.*D-02.*Lobby.*DR-01/);
 assert.equal(dual.manufacturer,"Not specified");assert.equal(dual.model,"Not specified");
 assert.equal(plates.find(r=>r.device==="Quad Data Wall Plate (4-port)").count,2);
 assert.equal(rows.reduce((n,r)=>n+r.count,0),10);
});
test("wall plates recalculate after changes and remain separate for copied prints",()=>{
 const original=dataPrint([drop("D-01","cat6")]);
 const copy={...original,id:"copy"};
 assert.equal(buildDeviceReport([original,copy],"parts",dataTypes,dataSystems).find(r=>r.deviceType==="Wall Plate").count,2);
 assert.equal(buildDeviceReport([original,copy],"print",dataTypes,dataSystems).filter(r=>r.deviceType==="Wall Plate").length,2);
 const changed=buildDeviceReport([dataPrint([drop("D-01","dual-data-drop")])],"parts",dataTypes,dataSystems);
 assert.equal(changed.filter(r=>r.deviceType==="Wall Plate").length,1);assert.ok(changed.some(r=>r.device==="Dual Data Wall Plate (2-port)"));
 assert.deepEqual(buildDeviceReport([dataPrint([])],"parts",dataTypes,dataSystems),[]);
 const legacy={...original,layoutJson:JSON.stringify([drop("D-01","cat6")])};
 assert.equal(buildDeviceReport([legacy],"parts",dataTypes,dataSystems).find(r=>r.deviceType==="Wall Plate").count,1);
});
