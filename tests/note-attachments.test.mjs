import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { DatabaseSync } from 'node:sqlite';
import { documentFileType, attachmentDisposition } from '../app/lib/note-attachments.ts';

async function route(path) {
  let source = readFileSync(path, 'utf8').replace(/import .* from "@\/app\/lib\/api";/, 'const { requireApiUser, getProjectRole, apiError } = globalThis.attachmentMocks;')
    .replace(/"@\/app\/lib\/access"/, JSON.stringify(new URL('../app/lib/access.ts', import.meta.url).href))
    .replace(/"@\/app\/lib\/note-attachments"/, JSON.stringify(new URL('../app/lib/note-attachments.ts', import.meta.url).href));
  return import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64'));
}
test('document extensions and response filenames reject active file types and header injection', () => {
  assert.equal(documentFileType('estimate.DOCX'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(documentFileType('bad.html'), null);
  assert.equal(documentFileType('bad.svg'), null);
  assert.equal(documentFileType('constructor'), null);
  assert.ok(!attachmentDisposition('bad"\r\nname.pdf').includes('\r'));
});
test('notes uploads persist, isolate prints, enforce membership and technician permissions, and remove files', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec('CREATE TABLE prints (id TEXT PRIMARY KEY, project_id TEXT); CREATE TABLE projects (id TEXT PRIMARY KEY); CREATE TABLE users (email TEXT PRIMARY KEY);');
  sql.exec(readFileSync('drizzle/0011_spicy_dragon_man.sql', 'utf8'));
  sql.exec("INSERT INTO projects VALUES ('project1'); INSERT INTO users VALUES ('tech@example.com'); INSERT INTO prints VALUES ('print1','project1');");
  const DB = { prepare(query) { let values=[]; return { bind(...args) { values=args; return this; }, async first() { return sql.prepare(query).get(...values) || null; }, async all() { return { results: sql.prepare(query).all(...values) }; }, async run() { return sql.prepare(query).run(...values); } }; } };
  const objects = new Map();
  const BUCKET = { async put(key, bytes) { objects.set(key,bytes); }, async get(key) { return objects.has(key) ? { body: objects.get(key) } : null; }, async delete(key) { objects.delete(key); } };
  let signedIn=true, role='TECHNICIAN';
  globalThis.attachmentMocks={requireApiUser:async()=>signedIn?{db:{},bindings:{DB,BUCKET},user:{email:'tech@example.com'}}:null,getProjectRole:async(_db,project)=>project==='project1'?role:null,apiError:e=>Response.json({error:String(e)},{status:500})};
  const base='app/api/projects/[projectId]/prints/[printId]/attachments/';
  const collection=await route(base+'route.ts'), item=await route(base+'[attachmentId]/route.ts');
  const context={params:Promise.resolve({projectId:'project1',printId:'print1'})};
  const upload=()=>{const form=new FormData();form.set('document',new File(['%PDF-1.7 test'],'Estimate.pdf',{type:'application/pdf'}));return new Request('https://example.test',{method:'POST',body:form});};
  signedIn=false;assert.equal((await collection.POST(upload(),context)).status,401);signedIn=true;
  role='VIEWER';assert.equal((await collection.POST(upload(),context)).status,403);
  role='TECHNICIAN';const result=await collection.POST(upload(),context);assert.equal(result.status,201,await result.clone().text());
  const {attachment}=await result.json();assert.equal(objects.size,1);
  assert.equal((await (await collection.GET(null,context)).json()).attachments.length,1);
  const wrong={params:Promise.resolve({projectId:'project1',printId:'print2',attachmentId:attachment.id})};
  assert.equal((await (await collection.GET(null,wrong)).json()).attachments.length,0);
  assert.equal((await item.GET(new Request('https://example.test'),wrong)).status,404);
  const one={params:Promise.resolve({projectId:'project1',printId:'print1',attachmentId:attachment.id})};
  role=null;assert.equal((await item.GET(new Request('https://example.test'),one)).status,403);
  role='VIEWER';const download=await item.GET(new Request('https://example.test'),one);assert.equal(download.status,200);assert.equal(await download.text(),'%PDF-1.7 test');assert.match(download.headers.get('content-disposition'),/^attachment/);
  assert.equal((await item.DELETE(null,one)).status,403);
  role='TECHNICIAN';assert.equal((await item.DELETE(null,one)).status,200);assert.equal(objects.size,0);
  assert.equal((await (await collection.GET(null,context)).json()).attachments.length,0);
  sql.close();
});
