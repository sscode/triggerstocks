const baseUrl = process.env.SMOKE_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

async function main() {
  const health = await getJson("/api/integrations/health");
  assert([200, 207].includes(health.status), `Expected health status 200/207, got ${health.status}`);
  assert(
    Array.isArray(health.body.checks) && health.body.checks.length >= 5,
    "Expected integration health checks."
  );

  const badStart = await postJson("/api/research/start", { ticker: "" });
  assert(badStart.status === 400, `Expected bad start request to return 400, got ${badStart.status}`);

  const start = await postJson("/api/research/start", {
    ticker: "NVDA",
    focus: "margin compression",
  });
  assert(start.status === 200, `Expected start request to return 200, got ${start.status}`);
  assert(start.body.mode === "demo" || start.body.mode === "trigger", "Expected start mode.");
  assert(start.body.plan?.dimensions?.length === 8, "Expected eight research dimensions.");

  const badApproval = await postJson("/api/research/approve", {
    tokenId: "",
    publicAccessToken: "",
  });
  assert(badApproval.status === 400, `Expected bad approval request to return 400, got ${badApproval.status}`);

  const demo = await fetchUrl("/api/research/demo?ticker=NVDA&focus=margin%20compression");
  assert(demo.status === 200, `Expected demo stream to return 200, got ${demo.status}`);
  const demoText = await demo.text();
  const completeLine = demoText.split("\n").find((line) => line.startsWith('data: {"id"'));
  assert(Boolean(completeLine), "Expected demo stream to emit a complete note.");

  const note = JSON.parse(completeLine!.slice("data: ".length));
  assert(note.sources?.length === 8, "Expected saved note to include eight sources.");

  const sharePage = await fetchUrl(`/research/${note.id}`);
  const shareHtml = await sharePage.text();
  assert(sharePage.status === 200, `Expected share page to return 200, got ${sharePage.status}`);
  assert(shareHtml.includes(note.id), "Expected share page to include saved note ID.");
  assert(shareHtml.includes("Item 1A risk-factor diff"), "Expected share page to include Item 1A section.");

  console.log(
    JSON.stringify(
      {
        ok: true,
        baseUrl,
        mode: start.body.mode,
        noteId: note.id,
      },
      null,
      2
    )
  );
}

async function getJson(path: string) {
  const response = await fetchUrl(path);
  return {
    status: response.status,
    body: await response.json(),
  };
}

async function postJson(path: string, body: unknown) {
  const response = await fetchUrl(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  return {
    status: response.status,
    body: await response.json(),
  };
}

function fetchUrl(path: string, init?: RequestInit) {
  return fetch(new URL(path, baseUrl), init);
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
