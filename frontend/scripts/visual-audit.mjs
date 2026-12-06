import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const OUT_DIR =
  process.env.VISUAL_AUDIT_OUT_DIR ||
  "/Users/gongyu/.gemini/antigravity/brain/f08715e5-631a-48d7-b0e2-9fb146134a4e/visual_audit";
const PORT = Number(process.env.VISUAL_AUDIT_PORT || 8876);
const BASE_URL = process.env.AUDIT_URL || `http://127.0.0.1:${PORT}`;

fs.mkdirSync(OUT_DIR, { recursive: true });

function findChromeExecutable() {
  const candidates = [
    process.env.SMOKE_BROWSER_EXECUTABLE,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/status`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}/status`);
}

function attachDiagnostics(page, tag, bag) {
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      bag.consoleErrors.push(`[${tag}] ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => {
    bag.pageErrors.push(`[${tag}] ${err.message}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      bag.httpErrors.push(`[${tag}] ${res.status()} ${res.url()}`);
    }
  });
}

async function assertNoOverflow(page, label, bag) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  if (metrics.scrollWidth > metrics.innerWidth + 1) {
    bag.overflows.push(`${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`);
  }
  return metrics;
}

async function assertImagesLoaded(page, selector, label, bag) {
  const broken = await page.evaluate((sel) => {
    const imgs = Array.from(document.querySelectorAll(sel));
    return imgs
      .filter((img) => !img.complete || img.naturalWidth <= 0)
      .map((img) => img.getAttribute("src"));
  }, selector);
  if (broken.length > 0) {
    bag.brokenImages.push(`${label}: ${broken.join(", ")}`);
  }
}

async function clearSealIfNeeded(page) {
  const targetingVisible = await page.locator('[data-testid="targeting-bar"]').isVisible().catch(() => false);
  if (!targetingVisible) return;
  const box = await page.locator('[data-testid="go-board-canvas"]').boundingBox();
  if (!box) return;
  const pts = [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.25, 0.75],
    [0.75, 0.75]
  ];
  for (const [rx, ry] of pts) {
    await page.mouse.click(box.x + box.width * rx, box.y + box.height * ry);
    await page.waitForTimeout(120);
  }
  await page.waitForSelector('[data-testid="targeting-bar"]', { state: "detached", timeout: 4000 }).catch(() => {});
}

async function tapCanvasPoint(page, rx, ry, useTouch = false) {
  const box = await page.locator('[data-testid="go-board-canvas"]').boundingBox();
  if (!box) throw new Error("Board canvas boundingBox missing");
  const x = box.x + box.width * rx;
  const y = box.y + box.height * ry;
  if (useTouch) {
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.click(x, y);
  }
}

async function runAudit() {
  let serverProc = null;
  if (!process.env.AUDIT_URL) {
    const py = path.join(REPO_ROOT, ".venv/bin/python");
    serverProc = spawn(py, ["server.py", "--no-katago", "--host", "127.0.0.1", "--port", String(PORT)], {
      cwd: REPO_ROOT,
      stdio: ["ignore", "pipe", "pipe"]
    });
    await waitForServer(BASE_URL);
  }

  const executablePath = findChromeExecutable();
  const browser = await chromium.launch({ executablePath, headless: true });

  const bag = {
    consoleErrors: [],
    pageErrors: [],
    httpErrors: [],
    overflows: [],
    brokenImages: [],
    touchMetrics: {},
    screenshots: []
  };

  try {
    // 1. Desktop 1440x900
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      attachDiagnostics(page, "desktop", bag);

      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await page.waitForSelector('[data-testid="new-game-modal"]');
      await assertNoOverflow(page, "desktop_lobby", bag);
      const p1 = path.join(OUT_DIR, "01_desktop_lobby.png");
      await page.screenshot({ path: p1 });
      bag.screenshots.push(p1);

      await page.click('[data-testid="mode-two_player"]');
      await page.click('[data-testid="size-9"]');
      await page.click('[data-testid="start-game-submit-btn"]');
      await page.waitForSelector('[data-testid="card-draft-modal"]');
      await page.waitForTimeout(300);
      await assertImagesLoaded(page, ".draft-medal", "desktop_draft", bag);
      await assertNoOverflow(page, "desktop_draft", bag);
      const p2 = path.join(OUT_DIR, "02_desktop_draft.png");
      await page.screenshot({ path: p2 });
      bag.screenshots.push(p2);

      // Prefer a non-seal card if available so board gameplay is immediate, otherwise handle seal cleanly
      const cards = page.locator('[data-testid^="draft-card-"]');
      await cards.first().click();
      await page.waitForSelector('[data-testid="card-draft-modal"]', { state: "detached", timeout: 5000 });
      await page.waitForTimeout(250);
      await clearSealIfNeeded(page);

      await tapCanvasPoint(page, 0.38, 0.38, false);
      await page.waitForTimeout(220);
      await tapCanvasPoint(page, 0.62, 0.62, false);
      await page.waitForTimeout(250);
      await assertNoOverflow(page, "desktop_playing", bag);
      const p3 = path.join(OUT_DIR, "03_desktop_playing.png");
      await page.screenshot({ path: p3 });
      bag.screenshots.push(p3);

      await page.click('[data-testid="topbar-settings-btn"]');
      await page.waitForSelector('[data-testid="settings-modal"]');
      await page.waitForTimeout(200);
      await assertNoOverflow(page, "desktop_settings", bag);
      const p4 = path.join(OUT_DIR, "04_desktop_settings.png");
      await page.screenshot({ path: p4 });
      bag.screenshots.push(p4);

      await page.goto(`${BASE_URL}/card-editor`, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      await assertNoOverflow(page, "desktop_card_editor", bag);
      const p5 = path.join(OUT_DIR, "05_desktop_card_editor.png");
      await page.screenshot({ path: p5 });
      bag.screenshots.push(p5);

      await ctx.close();
    }

    // 2. Tablet 820x1180
    {
      const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 } });
      const page = await ctx.newPage();
      attachDiagnostics(page, "tablet", bag);

      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await page.click('[data-testid="mode-two_player"]');
      await page.click('[data-testid="size-9"]');
      await page.click('[data-testid="start-game-submit-btn"]');
      await page.waitForSelector('[data-testid="card-draft-modal"]');
      await page.waitForTimeout(300);
      await assertImagesLoaded(page, ".draft-medal", "tablet_draft", bag);
      await assertNoOverflow(page, "tablet_draft", bag);
      const p6 = path.join(OUT_DIR, "06_tablet_draft.png");
      await page.screenshot({ path: p6 });
      bag.screenshots.push(p6);

      await page.locator('[data-testid^="draft-card-"]').first().click();
      await page.waitForSelector('[data-testid="card-draft-modal"]', { state: "detached", timeout: 5000 });
      await page.waitForTimeout(250);
      await clearSealIfNeeded(page);
      await tapCanvasPoint(page, 0.5, 0.5, false);
      await page.waitForTimeout(220);
      await tapCanvasPoint(page, 0.35, 0.65, false);
      await page.waitForTimeout(250);
      await assertNoOverflow(page, "tablet_playing", bag);
      const p7 = path.join(OUT_DIR, "07_tablet_playing.png");
      await page.screenshot({ path: p7 });
      bag.screenshots.push(p7);

      await ctx.close();
    }

    // 3. Mobile 390x844 (Touch device)
    {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true
      });
      const page = await ctx.newPage();
      attachDiagnostics(page, "mobile", bag);

      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await page.waitForSelector('[data-testid="new-game-modal"]');
      await page.waitForTimeout(200);
      await assertNoOverflow(page, "mobile_lobby", bag);
      const p8 = path.join(OUT_DIR, "08_mobile_lobby.png");
      await page.screenshot({ path: p8 });
      bag.screenshots.push(p8);

      await page.click('[data-testid="mode-two_player"]');
      await page.click('[data-testid="size-9"]');
      await page.click('[data-testid="start-game-submit-btn"]');
      await page.waitForSelector('[data-testid="card-draft-modal"]');
      await page.waitForTimeout(300);
      await assertImagesLoaded(page, ".draft-medal", "mobile_draft", bag);
      await assertNoOverflow(page, "mobile_draft", bag);
      const p9 = path.join(OUT_DIR, "09_mobile_draft.png");
      await page.screenshot({ path: p9 });
      bag.screenshots.push(p9);

      await page.locator('[data-testid^="draft-card-"]').first().click();
      await page.waitForSelector('[data-testid="card-draft-modal"]', { state: "detached", timeout: 5000 });
      await page.waitForTimeout(250);
      await clearSealIfNeeded(page);

      // Single tap previews stone & opens ConfirmMoveBar
      await tapCanvasPoint(page, 0.5, 0.5, true);
      await page.waitForSelector('[data-testid="confirm-move-bar"]');
      const dockMinHeight = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('[data-testid="mobile-dock"] button'));
        return Math.min(...btns.map((b) => b.getBoundingClientRect().height));
      });
      const confirmHeight = await page.evaluate(() => {
        const b = document.querySelector('[data-testid="confirm-play-btn"]');
        return b ? b.getBoundingClientRect().height : 0;
      });
      bag.touchMetrics = { dockMinHeight, confirmHeight };
      if (dockMinHeight < 44) {
        bag.overflows.push(`mobile dock button min height ${dockMinHeight} < 44px`);
      }
      if (confirmHeight < 44) {
        bag.overflows.push(`mobile confirm button height ${confirmHeight} < 44px`);
      }
      await assertNoOverflow(page, "mobile_playing_confirm", bag);
      const p10 = path.join(OUT_DIR, "10_mobile_playing_confirm.png");
      await page.screenshot({ path: p10 });
      bag.screenshots.push(p10);

      // Confirm stone placement then open MobileSheet
      await page.click('[data-testid="confirm-play-btn"]');
      await page.waitForTimeout(250);
      await page.click('[data-testid="dock-more-btn"]');
      await page.waitForSelector('[data-testid="mobile-sheet"]');
      await page.waitForTimeout(250);
      await assertNoOverflow(page, "mobile_sheet", bag);
      const p11 = path.join(OUT_DIR, "11_mobile_sheet.png");
      await page.screenshot({ path: p11 });
      bag.screenshots.push(p11);

      await ctx.close();
    }
  } finally {
    await browser.close();
    if (serverProc) {
      serverProc.kill("SIGTERM");
    }
  }

  const ok =
    bag.consoleErrors.length === 0 &&
    bag.pageErrors.length === 0 &&
    bag.httpErrors.length === 0 &&
    bag.overflows.length === 0 &&
    bag.brokenImages.length === 0;

  console.log(JSON.stringify({ ok, ...bag }, null, 2));
  if (!ok) process.exit(1);
}

runAudit().catch((err) => {
  console.error(err);
  process.exit(1);
});
