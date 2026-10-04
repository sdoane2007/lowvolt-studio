import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { jsPDF } from 'jspdf';
import { buildWireEstimate, roundedWireFeet } from '../app/lib/wire-estimate.ts';
const source=fs.readFileSync('app/projects/[projectId]/project-client.tsx','utf8');
const fn=source.slice(source.indexOf('  async function downloadReportPdf()'),source.indexOf('\n  if (!data) return')).replace('const { jsPDF } = await import("jspdf");','const { jsPDF } = mocks;');
const code=ts.transpileModule(fn,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
for (const grouping of ['print','door','location','parts']) test(`report PDF downloads and keeps a fallback link: ${grouping}`,async()=>{
 const errors=[],states=[],texts=[];let prepared,blob,clicked=0,appended=0;
 const link={click(){clicked++;},remove(){}};
 const params={buildWireEstimate,roundedWireFeet,mocks:{jsPDF:function(options){const pdf=new jsPDF(options); const original=pdf.text; pdf.text=function(value,...args){texts.push(value);return original.call(this,value,...args);};return pdf;}},data:{project:{name:'MMP',siteName:'MMP'},prints:[{id:'cctv',name:'CCTV',quotedHours:280,layoutJson:JSON.stringify({placements:[{id:'cam',typeId:'camera',pageNumber:3,wireEstimate:{type:'Cat6',lengthFeet:100,runs:2,overagePercent:25}},{id:'missing',typeId:'camera',label:'Missing camera',pageNumber:4}]})},{id:'access',name:'Access',quotedHours:424}]},exportingReport:false,setExportingReport:x=>states.push(x),setError:x=>errors.push(x),setPreparedReport:x=>prepared=x,reportRows:Array.from({length:50},(_,i)=>({group:i<25?'CCTV':'Access',groupKey:i<25?'1':'2',system:'Video',device:'Camera',deviceType:'Camera',manufacturer:'Illustra',model:'Pro',count:26,sheets:[{name:'Print',labels:['Page 1 Camera','Page 2 Camera','Page 3 Camera']}]})),reportTotals:{devices:1300,types:1,prints:2},reportGrouping:grouping,chunkItems:(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n)),URL:{createObjectURL:b=>{blob=b;return 'blob:report';}},document:{createElement:()=>link,body:{appendChild(){appended++;}}}};
 await new Function(...Object.keys(params),code+';return downloadReportPdf();')(...Object.values(params));
 assert.deepEqual(errors,['']);assert.deepEqual(states,[true,false]);assert.equal(clicked,1);assert.equal(appended,1);assert.deepEqual(prepared,{url:'blob:report',name:'MMP-device-report.pdf'});assert.equal(link.download,prepared.name);assert.equal(blob.type,'application/pdf');const bytes=await blob.text();assert.ok(bytes.startsWith('%PDF-'));assert.ok(bytes.length>5000);assert.ok(texts.includes('WIRE ESTIMATES'));assert.ok(texts.some(t=>String(t).includes('Base 200 ft + overage 50 ft | Total 250 ft')));assert.ok(!texts.some(t=>String(t).includes('Missing camera')));assert.ok(!texts.some(t=>String(t).includes('INCOMPLETE WIRE INFORMATION')));assert.ok(texts.includes('No complete wire estimates entered for this print.'));assert.ok(texts.includes('QUOTED LABOR HOURS BY PRINT'));
});
