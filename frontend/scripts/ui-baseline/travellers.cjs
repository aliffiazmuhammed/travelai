// Run after npm run build. Use local Chrome or set PLAYWRIGHT_CHANNEL=chromium
// with Playwright's Chromium installed. API requests are fulfilled in memory.
// On failure a trace and a screenshot land in UI_ARTIFACTS_DIR (default
// test-results/travellers) so CI can upload them.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const nodePath = require("node:path");

const ARTIFACTS = nodePath.resolve(
  process.env.UI_ARTIFACTS_DIR || "test-results/travellers",
);

const user = {
  _id: "123456789012345678901234",
  name: "Anya Rao",
  handle: "anya",
  email: "anya@example.test",
};
const trip = {
  _id: "1".repeat(24),
  title: "Coffee and trails in Coorg",
  role: "owner",
  workspace: "personal",
  status: "planned",
  rev: 1,
  recruitment: "open",
  members: [{ role: "owner", userId: user._id }],
  fellowship: {
    destination: "Coorg",
    capacity: 4,
    month: "2028-03",
    introduction: "A weekend on the trails.",
  },
  tripDetails: { trip_title: "Coffee and trails in Coorg" },
  expenses: [],
  participants: [],
};
const routes = [
  "/",
  "/auth",
  "/welcome",
  "/fellowships",
  "/fellowships/new",
  "/dashboard",
  "/profile",
  "/profile#travel-style",
  "/settings",
  ...["overview", "itinerary", "expenses"].map(
    (view) => "/dashboard?fellowship=" + trip._id + "&view=" + view,
  ),
  "/fellowships/" + trip._id + "/chat",
];
function fixture(path) {
  if (path === "/api/auth/me") return { user };
  if (path.endsWith("/key-backup"))
    return { backup: { v: 1, userId: user._id, enrolled: false, revision: 0 } };
  if (path.endsWith("/config"))
    return {
      navigation: true,
      recruitment: true,
      enabled: true,
      capacityLimit: 8,
    };
  if (path === "/api/itinerary") return [trip];
  if (path.endsWith("/" + trip._id)) return trip;
  if (path.endsWith("/members")) return { members: trip.members };
  if (path.endsWith("/comments")) return { comments: [] };
  if (path.endsWith("/polls")) return { polls: [] };
  if (path.endsWith("/join-requests")) return { requests: [] };
  if (path.endsWith("/style")) return { style: null };
  if (path.endsWith("/blocks")) return { blocks: [] };
  if (path.endsWith("/account-deletion-request")) return { request: null };
  if (path === "/api/fellowships")
    return {
      items: [
        {
          ...trip.fellowship,
          id: trip._id,
          title: trip.title,
          handle: user.handle,
          occupancy: 1,
          reasons: [],
        },
      ],
    };
  return {};
}

async function run(base) {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const ctx = await browser.newContext({
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await ctx.tracing.start({ screenshots: true, snapshots: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(9000);
    const failures = [],
      seen = new Set();
    let path, requests;
    try {
      page.on("pageerror", (e) => failures.push([path, e.message]));
      await ctx.route("**/*", (r) => {
        const u = new URL(r.request().url()),
          p = u.pathname;
        if (!p.startsWith("/api/"))
          return u.origin === base ? r.continue() : r.abort();
        requests++;
        const json = fixture(p);
        return r.fulfill({
          status: path === "/auth" && p === "/api/auth/me" ? 401 : 200,
          json,
        });
      });
      for (path of routes) {
        requests = 0;
        await page.setViewportSize({ width: 320, height: 800 });
        await page.goto("about:blank");
        await page.goto(base + path);
        await page.locator("main").first().waitFor();
        await page.locator("main h1").first().waitFor();
        assert.equal(new URL(page.url()).pathname, new URL(base + path).pathname);
        if (path.includes("view=expenses"))
          await page.getByText("No expenses yet").waitFor();
        if (path.includes("view=itinerary"))
          await page.getByText("No days planned yet").waitFor();
        if (path.endsWith("/chat"))
          await page.getByLabel("Group conversation").waitFor();
        if (path.endsWith("#travel-style"))
          await page.locator("#travel-style").waitFor();
        if (path === "/fellowships")
          await page.locator(".partner-card").first().waitFor();
        const skip = page.getByRole("link", { name: "Skip to main content" });
        if (path === "/" || path === "/auth" || path === "/welcome") {
          await page.keyboard.press("Tab");
          assert(
            await skip.evaluate((el) => el === document.activeElement),
            path + " first tab",
          );
        }
        await skip.press("Enter");
        assert(
          await page.evaluate(() => document.activeElement.id === "main-content"),
          path + " skip focus",
        );
        assert.equal(page.url(), base + path);
        if (path === "/" || path === "/welcome") {
          const trigger = page.getByRole("button", {
            name: path === "/" ? "Menu" : "Account menu",
            exact: true,
          });
          await trigger.press("Enter");
          await page.locator('[aria-expanded="true"]').first().waitFor();
          await page.keyboard.press(path === "/" ? "Tab" : "ArrowDown");
          await page.keyboard.press("Escape");
          await page.waitForFunction(
            () =>
              document.activeElement?.getAttribute("aria-expanded") === "false",
          );
        }
        await page.waitForTimeout(200);
        await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
        for (const width of [320, 390, 768, 1024, 1360]) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(100);
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          );
          if (overflow > 0) failures.push([path, width, "overflow", overflow]);
          if (width !== 320 && width !== 1360) continue;
          const violations = await page.evaluate(async () =>
            (
              await window.axe.run({
                runOnly: {
                  type: "tag",
                  values: [
                    "wcag2a",
                    "wcag2aa",
                    "wcag21a",
                    "wcag21aa",
                    "wcag22aa",
                  ],
                },
              })
            ).violations.map((v) => [
              v.id,
              v.nodes.map((n) => [
                n.target.join(" "),
                n.failureSummary.slice(0, 130),
              ]),
            ]),
          );
          for (const [id, nodes] of violations)
            for (const [target, msg] of nodes) {
              const key = id + target;
              if (!seen.has(key)) {
                seen.add(key);
                failures.push([path, width, id, target, msg]);
              }
            }
        }
        if (path === "/" && requests)
          failures.push([path, "homepage API requests", requests]);
        console.log("checked", path, failures.length);
      }
      await freshPublish(browser, base, failures);
      console.log(JSON.stringify(failures));
      assert.equal(failures.length, 0);
    } catch (error) {
      fs.mkdirSync(ARTIFACTS, { recursive: true });
      await page
        .screenshot({ path: nodePath.join(ARTIFACTS, "failure.png"), fullPage: true })
        .catch(() => {});
      await ctx.tracing
        .stop({ path: nodePath.join(ARTIFACTS, "trace.zip") })
        .catch(() => {});
      console.error("Failure artifacts written to", ARTIFACTS, "at", path);
      throw error;
    }
  } finally {
    await browser.close();
  }
}
// Issue #34: a brand-new account goes from /fellowships/new to a published
// invitation in one flow, choosing its traveller handle on the review step.
async function freshPublish(browser, base, failures) {
  const ctx = await browser.newContext({
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => failures.push(["fresh publish", e.message]));
  const fresh = { ...user, handle: undefined };
  const saved = [];
  await ctx.route("**/*", (r) => {
    const req = r.request(),
      u = new URL(req.url()),
      p = u.pathname;
    if (!p.startsWith("/api/"))
      return u.origin === base ? r.continue() : r.abort();
    if (p === "/api/auth/csrf") return r.fulfill({ json: { csrfToken: "t" } });
    if (p === "/api/auth/me") return r.fulfill({ json: { user: fresh } });
    if (p === "/api/auth/profile/handle-available") {
      const handle = u.searchParams.get("handle");
      return r.fulfill({
        json: { success: true, handle, available: handle !== "anya", reason: handle === "anya" ? "taken" : undefined },
      });
    }
    if (p === "/api/auth/profile" && req.method() === "PATCH") {
      fresh.handle = req.postDataJSON().handle;
      saved.push(fresh.handle);
      return r.fulfill({ json: { success: true, user: fresh } });
    }
    if (p === "/api/fellowships" && req.method() === "POST")
      return r.fulfill({ json: { id: trip._id, rev: 1 } });
    if (p.endsWith("/recruitment"))
      return fresh.handle
        ? r.fulfill({ json: { recruitment: "open", rev: 2 } })
        : r.fulfill({
            status: 400,
            json: { message: "Choose a traveller handle in your profile first.", code: "HANDLE_REQUIRED" },
          });
    return r.fulfill({ json: fixture(p) });
  });
  try {
    await page.goto(base + "/fellowships/new");
    await page.getByLabel("Journey title").fill("Coffee and trails");
    await page.getByLabel("Destination or activity").fill("Coorg");
    await page.getByLabel("Your invitation").fill("A weekend on the trails.");
    await page.getByRole("button", { name: "Choose your group" }).click();
    await page.getByRole("button", { name: "Review invitation" }).click();
    const field = page.getByLabel("Choose your traveller handle");
    await field.waitFor();
    // Publishing without a handle is stopped on the page, with focus on the field.
    await page.getByRole("button", { name: "Publish invitation" }).click();
    await page.getByRole("alert").filter({ hasText: "Choose a handle to publish." }).waitFor();
    assert(await field.evaluate((el) => el === document.activeElement), "handle focus");
    await field.fill("anya");
    await page.getByText("That handle is already taken.").waitFor();
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const violations = await page.evaluate(async () =>
      (await window.axe.run({ runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } }))
        .violations.map((v) => v.id + " " + v.nodes.map((n) => n.target.join(" ")).join(", ")),
    );
    for (const v of violations) failures.push(["fresh publish", v]);
    await field.fill("@Anya_Walks");
    await page.getByText("That handle is available.").waitFor();
    await page.getByRole("button", { name: "Publish invitation" }).click();
    await page.waitForURL(base + "/fellowships/" + trip._id);
    assert.deepEqual(saved, ["anya_walks"]);
    console.log("checked fresh-account publish", failures.length);
  } finally {
    await ctx.close();
  }
}

async function previewBuild() {
  const { preview } = await import("vite");
  const server = await preview({
    preview: { host: "127.0.0.1", port: 4187, strictPort: false },
    logLevel: "error",
  });
  try {
    await run("http://127.0.0.1:" + server.httpServer.address().port);
  } finally {
    await server.close();
  }
}
previewBuild().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
