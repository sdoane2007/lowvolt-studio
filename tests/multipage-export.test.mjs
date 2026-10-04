import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { pageItems, pageSetupJson } from '../app/lib/print-pages.ts';
const source=readFileSync('app/projects/[projectId]/prints/[printId]/print-editor.tsx','utf8');
let fn=source.slice(source.indexOf('  async function downloadPdf() {'),source.indexOf('\n  const activePrintDocument'));
fn=fn.replace('const { jsPDF } = await import("jspdf");','const { jsPDF } = mocks;');
const code=ts.transpileModule(fn,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
test('download from page two exports every sheet in order with isolated overlays and setup',async()=>{
 const rendered=[],titles=[],fovs=[],progress=[],saved=[],errors=[];
 let pageAdds=0,images=0;
 const context=new Proxy({measureText:()=>({width:10})},{get:(o,k)=>o[k]||(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 const canvas=()=>({width:0,height:0,getContext:()=>context,toDataURL:()=>"image"});
 const mocks={jsPDF:class{internal={pageSize:{getWidth:()=>2592,getHeight:()=>1728}};addPage(){pageAdds++;}setProperties(){}addImage(){images++;}save(name){saved.push(name);}}};
 const params={mocks,exportingPdf:false,kind:'pdf',print:{name:'Four sheets'},setupStep:null,blueprintActive:true,setExportingPdf:()=>{},setError:x=>errors.push(x),setExportPage:n=>progress.push(n),pageNumber:2,pageCount:4,
  document:{createElement:canvas},window:{setTimeout:cb=>{cb();}},pdfRef:{current:{numPages:4,getPage:async n=>({getViewport:({scale,rotation})=>({width:(rotation===90?400:600)*scale,height:(rotation===90?600:400)*scale}),render:({viewport})=>{rendered.push([n,viewport]);return {promise:Promise.resolve()};}})}},imageRef:{current:null},
  setupJson:JSON.stringify({rotation:0,crop:null,pixelsPerFoot:10,complete:true,pages:{2:{rotation:90,crop:{x:.1,y:.1,w:.8,h:.8},pixelsPerFoot:20,complete:true}}}),parseSetup:s=>({rotation:0,crop:null,pixelsPerFoot:null,...JSON.parse(s)}),pageItems,pageSetupJson,
  allPlacements:[{id:'one',pageNumber:1,typeId:'x'},{id:'two',pageNumber:2,typeId:'x',doorPackageId:'d'}],allDoorPackages:[{id:'d',pageNumber:2,displayMode:'package',iconScale:100,x:50,y:50,label:'Door 2'}],allFovWalls:[{pageNumber:4,x1:0,y1:0,x2:10,y2:10}],allLineRuns:[],allPhotos:[],
  buildLegendItems:p=>p.map(x=>({name:x.id})),fullCrop:{x:0,y:0,w:1,h:1},PDF_BASE_SCALE:1,TITLE_BLOCK_HEIGHT:100,LEGEND_COLUMNS:3,LEGEND_ROW_HEIGHT:20,SHEET_MARGIN:20,TITLE_BLOCK_GAP:10,FOV_PIXELS_PER_FOOT:10,ARCH_D_HEIGHT_POINTS:1728,ARCH_D_WIDTH_POINTS:2592,ARCH_D_MARGIN_POINTS:20,MIN_RENDERED_ICON_SIZE:10,
  renderFovExport:(crop,placements,walls,scale)=>{fovs.push({crop,placements,walls,scale});return canvas();},showFovWalls:true,drawLineRunsExport:()=>{},catalogForPlacement:()=>null,photoForPlacement:()=>'',loadExportImage:async()=>null,clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),deviceInstallStatusDetails:{},showDeviceLabels:true,drawExportMarkerLabel:()=>{},drawContainedImage:()=>{},project:{},drawExportTitleBlock:(_ctx,v)=>titles.push(v)};
 await new Function(...Object.keys(params),code+'; return downloadPdf();')(...Object.values(params));
 assert.deepEqual(errors,['']);assert.deepEqual(rendered.map(x=>x[0]),[1,2,3,4]);assert.equal(pageAdds,3);assert.equal(images,4);assert.equal(saved[0],'Four-sheets-all-pages.pdf');
 assert.deepEqual(titles.map(t=>[t.pageNumber,t.pageCount]),[[1,4],[2,4],[3,4],[4,4]]);
 assert.deepEqual(titles.map(t=>t.legendItems.map(i=>i.name)),[['one'],['two'],[],[]]);
 assert.equal(fovs[1].placements.length,0);assert.equal(fovs[3].walls.length,1);assert.equal(fovs[0].walls.length,0);
 assert.equal(fovs[1].scale,20);assert.equal(fovs[1].crop.w,320);assert.equal(fovs[2].crop.w,600);
 assert.deepEqual(progress,[1,2,3,4,0]);assert.equal(params.pageNumber,2);
});
