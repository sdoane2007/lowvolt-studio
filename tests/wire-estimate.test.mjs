import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWireEstimate,validWire,wireFeet,roundedWireFeet} from '../app/lib/wire-estimate.ts';
const wire=(type='Cat6',lengthFeet=100,runs=1,overagePercent=25)=>({type,lengthFeet,runs,overagePercent});
const print=(id,devices)=>({id,name:'Floor',layoutJson:JSON.stringify({placements:devices,doorPackages:[{id:'door',displayMode:'package'}]})});
const device=(id,w,other={})=>({id,typeId:'camera',label:id,wireEstimate:w,...other});
test('per-device overage applies to every cable run and totals stay separated by print',()=>{
 const a=device('a',wire('Cat6',100,2,25),{doorPackageId:'door'});
 const result=buildWireEstimate([print('one',[a,a,device('b',wire('cat6',50,1,10),{pageNumber:2})]),print('two',[a])]);
 assert.equal(result.rows.length,2);assert.equal(result.totals.length,1);
 assert.equal(result.totals[0].base,450);assert.equal(result.totals[0].total,555);
 assert.equal(result.totals[0].devices,3);assert.equal(result.totals[0].runs,5);
 assert.equal(result.rows.find(r=>r.printId==='one').total,305);
});
test('missing entries are visible, wireless devices excluded, and distinct wire specifications stay separate',()=>{
 const result=buildWireEstimate([print('one',[device('a',wire('18/2',40)),device('b',wire('18/2 FPLP',40)),device('c',undefined),device('d',wire('Cat6',null)),device('e',{...wire(),excluded:true})])]);
 assert.equal(result.totals.length,2);assert.equal(result.missing.length,2);assert.equal(result.excluded,1);
});
test('zero overage, fractional runs lengths, legacy data and validation',()=>{
 assert.equal(wireFeet(wire('22/6',10.5,3,0)).total,31.5);
 assert.equal(validWire(wire('22/6',-1)),false);assert.equal(validWire(wire('Cat6',Infinity)),false);
 assert.equal(validWire(wire('Cat6',100,1,-5)),false);assert.equal(validWire(wire('Cat6',100,1.5)),false);
 const p={id:'p',name:'Plan',layoutJson:JSON.stringify([device('a',wire('22/6',10.5,3,0))])};
 assert.equal(buildWireEstimate([p]).totals[0].total,31.5);
 const copy=JSON.parse(JSON.stringify(p));copy.id='copy';assert.equal(buildWireEstimate([p,copy]).totals[0].total,63);
});

test("rounding avoids an extra foot from floating point overage",()=>{ assert.equal(roundedWireFeet(wireFeet(wire("Cat6",100,1,10)).total),110); assert.equal(roundedWireFeet(110.1),111); });
test('jack quantities multiply cable runs and overage',()=>{
 const result=buildWireEstimate([print('p',[device('jack',wire('Cat6',100,1,25),{typeId:'data-jack',quantity:24})])]);
 assert.equal(result.totals[0].runs,24);assert.equal(result.totals[0].base,2400);assert.equal(result.totals[0].total,3000);
});
