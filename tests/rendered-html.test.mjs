import assert from "node:assert/strict";
import test from "node:test";

test("renders the LowVolt Studio public landing page", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  const html = await response.text();
  assert.match(html, /LowVolt Studio/i);
  assert.match(html, /LowVolt Studio \| Low-Voltage Blueprint Design Software/);
  assert.match(html, /Design security, access control, video, fire alarm, and network systems on one floor plan/);
  assert.match(html, /href="#request-access"/);
  assert.match(html, /href="\/signup"/);
  assert.match(html, /action="https:\/\/formsubmit.co\/sdoane@clearlp.com"/);
  assert.match(html, /name="team_size"/);
  assert.equal((html.match(/name="systems\[\]"/g) ?? []).length, 6);
  assert.match(html, /href="\/privacy"/);
  assert.match(html, /href="\/terms"/);
  assert.ok(html.indexOf('id="request-access"') < html.indexOf('Design every connection.</h2>'));
});
