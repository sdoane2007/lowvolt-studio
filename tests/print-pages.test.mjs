import assert from "node:assert/strict";
import test from "node:test";
import { pageItems, replacePageItems, pageSetupJson } from "../app/lib/print-pages.ts";
import { templateDevice } from "../app/lib/door-package-templates.ts";

test("legacy layouts stay on page one; new pages start empty", () => {
  const legacy = [{id:"reader",x:100}, {id:"camera",x:200}];
  assert.deepEqual(pageItems(legacy, 1), legacy);
  assert.deepEqual(pageItems(legacy, 2), []);
});
test("editing, deleting, and reloading one page preserves every other page", () => {
  let all = [{id:"legacy",x:100}];
  all = replacePageItems(all, 2, [{id:"page2",x:200}]);
  all = replacePageItems(all, 1, [{id:"legacy",x:150}, {id:"new1",x:300}]);
  all = JSON.parse(JSON.stringify(all));
  assert.deepEqual(pageItems(all,2), [{id:"page2",x:200,pageNumber:2}]);
  assert.equal(pageItems(all,1).length, 2);
  all = replacePageItems(all, 2, []);
  assert.equal(pageItems(all,1).length, 2);
  assert.equal(pageItems(all,2).length, 0);
});
test("a delayed update retains its original page without moving another page's items", () => {
  const items = [{id:"a",pageNumber:1},{id:"b",pageNumber:2}];
  const updated = replacePageItems(items,1,[{id:"a",pageNumber:1,installStatus:"TESTED"}]);
  assert.deepEqual(pageItems(updated,2), [{id:"b",pageNumber:2}]);
  assert.equal(pageItems(updated,1)[0].installStatus,"TESTED");
});
test("crop, rotation, and scale are independent per page", () => {
  const legacy = {rotation:90,crop:{x:.1,y:.1,w:.8,h:.8},pixelsPerFoot:14,complete:true};
  assert.deepEqual(JSON.parse(pageSetupJson(JSON.stringify(legacy),1)),legacy);
  assert.deepEqual(JSON.parse(pageSetupJson(JSON.stringify(legacy),2)),{});
  const second = {rotation:0,crop:null,pixelsPerFoot:27,complete:true};
  const saved = JSON.stringify({...legacy,pages:{2:second}});
  assert.deepEqual(JSON.parse(pageSetupJson(saved,1)),{...legacy,pages:{2:second}});
  assert.deepEqual(JSON.parse(pageSetupJson(saved,2)),second);
});
test("saved packages do not inherit the source page", () => {
  const template = templateDevice({typeId:"reader",subtypeId:"signo",pageNumber:4});
  assert.equal("pageNumber" in template,false);
  const copy = replacePageItems([],2,[{...template,id:"new-device"}]);
  assert.equal(copy[0].pageNumber,2);
});
