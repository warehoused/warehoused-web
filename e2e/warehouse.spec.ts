import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { dockedPose, dockHall, parseDockId, siteLayout, toWorld, type AisleDto, type AuditDto, type CountDto, type DockDto, type MovementDto, type PalletDto, type PlaceDto, type ReceiptDto, type Snapshot, type VisitDto } from '@warehoused/contracts';

type Hook = { warehoused: { motion: { latest(id: string): { x: number; z: number } | null }; useStore: { getState(): { interior: { places: Record<string, PlaceDto> } | null; entities: { [K in keyof Snapshot['entities']]: Record<string, Snapshot['entities'][K][number]> } } } } };

async function signIn(page: Page, role: string) {
  const { users } = JSON.parse(readFileSync('.demo/e2e/demo-credentials.json', 'utf8')) as { users: { email: string; password: string; role: string }[] };
  const user = users.find((u) => u.role === role)!;
  await page.goto('/');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  const status = page.getByRole('status'), refused = page.getByText(/^Rate limit exceeded/);
  await expect(async () => {
    // The tests can sign in more often per minute than the API allows anyone to.
    if (!(await status.count())) await page.getByRole('button', { name: 'Sign in' }).click({ timeout: 2000 });
    await expect(status.or(refused).first()).toBeVisible();
    await expect(status).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 90_000, intervals: [5000] });
  await expect(status).toContainText('Live', { timeout: 60_000 });
}
const post = (page: Page, path: string, body: unknown) => page.evaluate(async ([p, b]) => (await fetch(`/api/v1/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: b })).status, [path, JSON.stringify(body)] as const);
const entities = (page: Page) => page.evaluate(() => { const e = (window as unknown as Hook).warehoused.useStore.getState().entities; return { visits: Object.values(e.visit), docks: Object.values(e.dock) }; });

/** A failed test must not leave the yard standing still for the next one. */
test.afterEach(async ({ page }) => { await post(page, 'demo/speed', { paused: false, speed: 1 }).catch(() => undefined); });

test('an operator reassigns a truck and every view agrees', async ({ page }) => {
  await signIn(page, 'admin');
  // Wait for a truck that can still be redirected, then freeze the yard around it.
  let visit!: VisitDto;
  // Its goods are in one area, so only the docks of that area will do.
  const area = (dock: string) => { const { siteId, index } = parseDockId(dock); return dockHall(siteLayout(siteId), index).hall.code; };
  const movable = (visits: VisitDto[], docks: DockDto[]) => visits.find((v) => v.state === 'assigned' && docks.some((d) => d.status === 'available' && area(d.id) === area(v.dockId!)));
  await expect(async () => {
    expect(await post(page, 'demo/speed', { paused: false })).toBe(200);
    await expect.poll(async () => { const e = await entities(page); return !!movable(e.visits, e.docks); }, { timeout: 60_000, intervals: [150] }).toBe(true);
    expect(await post(page, 'demo/speed', { paused: true })).toBe(200);
    // On a slow computer the truck may have arrived in the meantime.
    await page.waitForTimeout(2000);
    const e = await entities(page), still = movable(e.visits, e.docks);
    expect(still).toBeTruthy();
    visit = still!;
  }).toPass({ timeout: process.env.CI ? 200_000 : 60_000 });

  await page.keyboard.press('/');
  await page.keyboard.type(visit.truckId);
  await page.getByRole('option', { name: visit.truckId }).first().click();
  const panel = page.getByRole('region', { name: `${visit.truckId} details` });
  await expect(panel).toBeVisible();
  const option = panel.getByRole('listitem').first(), bay = (await option.locator('p').first().innerText()).match(/Dock \d+/)![0];
  await option.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(`${visit.truckId} is going to ${bay}`)).toBeVisible();
  await expect(panel.getByRole('button', { name: bay, exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /Trucks/ }).click();
  await expect(page.getByRole('tabpanel').getByRole('button', { name: new RegExp(visit.truckId) })).toContainText(bay);

  const audit = await page.evaluate(async () => (await fetch('/api/v1/admin/audit')).json() as Promise<AuditDto[]>);
  expect(audit[0]).toMatchObject({ action: 'truck.assign_dock', target: visit.truckId, siteId: visit.siteId });

  // The truck in the 3D scene drives there.
  await post(page, 'demo/speed', { paused: false, speed: 4 });
  const dock = `${visit.siteId}-D${bay.split(' ')[1]}`, site = siteLayout(visit.siteId), target = toWorld(site, dockedPose(site, parseDockId(dock).index));
  await expect.poll(async () => { const p = await page.evaluate((id) => (window as unknown as Hook).warehoused.motion.latest(id), visit.truckId); return Math.hypot(p!.x - target.x, p!.z - target.z); }, { timeout: 40_000 }).toBeLessThan(1);
  await expect.poll(async () => (await entities(page)).docks.find((d) => d.id === dock)?.truckId).toBe(visit.truckId);
  await post(page, 'demo/speed', { speed: 1 });
});

test('a viewer sees everything but can change nothing', async ({ page }) => {
  await signIn(page, 'viewer');
  await page.getByRole('tab', { name: /Dock workers/ }).click();
  await page.getByRole('tabpanel').getByRole('button').first().click();
  await expect(page.getByRole('region', { name: /DJ-01 details/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recall to base' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Demo controls' })).toHaveCount(0);
  expect(await post(page, 'forklifts/DJ-01/recall', { expectedVersion: 1 })).toBe(403);
  expect(await post(page, 'demo/reset', {})).toBe(403);
});

test('the dashboard recovers when its connection drops', async ({ page }) => {
  const sockets: { close(): Promise<void> }[] = [];
  await page.routeWebSocket(/\/ws$/, (ws) => { ws.connectToServer(); sockets.push(ws); });
  await signIn(page, 'manager');
  await sockets[0]!.close();
  await expect(page.getByRole('status')).toContainText('Reconnecting');
  await expect(page.getByRole('status')).toContainText('Live');
  expect(sockets).toHaveLength(2);
});

test('an incident raises an alert and can be marked as seen', async ({ page }) => {
  await signIn(page, 'manager');
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByRole('button', { name: 'Break down a forklift' }).click();
  await expect(page.getByText(/Incident started on [A-Z]{2}-/)).toBeVisible();
  await expect(page.getByRole('region', { name: /^[A-Z]{2}-\d+ details/ })).toContainText('Broken down');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Alerts/ }).click();
  await expect(page.getByText(/has broken down/)).toBeVisible();
  await page.getByRole('button', { name: 'Seen' }).first().click();
  await expect(page.getByText('Marked as seen')).toBeVisible();
});

test('a visitor can enter with an account from the sign-in page', async ({ page }) => {
  await page.goto('/');
  const accounts = page.getByRole('region', { name: 'Try it with a demo account' }), { users } = JSON.parse(readFileSync('.demo/e2e/demo-credentials.json', 'utf8')) as { users: { email: string; password: string }[] };
  for (const u of users) { await expect(accounts.getByText(u.email, { exact: true })).toBeVisible(); await expect(accounts.getByText(u.password, { exact: true })).toBeVisible(); }
  await accounts.getByRole('button', { name: 'Enter as viewer' }).click();
  await expect(page.getByRole('status')).toContainText('Live', { timeout: 60_000 });
});

test('signing out ends the session', async ({ page }) => {
  await signIn(page, 'operator');
  await expect(page.getByRole('button', { name: 'Switch site' })).toContainText('Millbrook DC');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Password')).toBeVisible();
  expect(await page.evaluate(async () => (await fetch('/api/v1/auth/me')).status)).toBe(401);
});

const fetched = <T,>(page: Page, path: string) => page.evaluate(async (p) => (await fetch(`/api/v1/${p}`)).json(), path) as Promise<T>;

test('a pallet moved by hand shows the same place in the rack, the panel, the history and the 3D view', async ({ page }) => {
  test.setTimeout(process.env.CI ? 600_000 : 150_000);
  await signIn(page, 'manager');
  await page.keyboard.press('i');
  await expect(page.getByRole('region', { name: 'Rack colours' })).not.toContainText('Loading');
  // An aisle in another area opens that area.
  await page.getByRole('region', { name: 'Millbrook DC details' }).getByRole('button', { name: 'Aisle FE' }).click();
  await expect(page.getByRole('region', { name: 'Areas' }).getByRole('button', { name: /^Freezer/ })).toHaveAttribute('aria-pressed', 'true');
  const position = page.getByRole('gridcell').getByRole('button', { name: /^FE\d\d0[2-6]: (?!free|a pallet|occupied)/ }).first(), product = (await position.getAttribute('aria-label'))!.split(': ')[1]!;
  await position.click();
  await page.getByRole('region', { name: /^[DCF][A-J]\d{4} details$/ }).getByRole('button', { name: /^PAL-/ }).click();
  const panel = page.getByRole('region', { name: `${product} details` });
  await expect(panel.locator('h2 + p')).toHaveText(/^PAL-/);
  const palletId = (await panel.locator('h2 + p').innerText()).split(' ')[0]!;
  await panel.getByRole('button', { name: 'Choose another position' }).click();
  const option = panel.getByRole('listitem').filter({ hasText: 'Recommended' });
  await expect(option).toContainText('Freezer');
  const target = (await option.locator('p').first().innerText()).replace('Recommended', '').trim();
  // The message is only there for a few seconds, so the wait starts before the click.
  await Promise.all([expect(page.getByText(`${palletId} goes to ${target}`)).toBeVisible(), option.getByRole('button', { name: 'Use' }).click()]);
  await post(page, 'demo/speed', { speed: 10 });
  await expect(panel.getByRole('button', { name: target })).toBeVisible({ timeout: 90_000 });
  await post(page, 'demo/speed', { speed: 1 });
  const pallet = await fetched<PalletDto>(page, `pallets/${palletId}`), history = await fetched<MovementDto[]>(page, `movements?siteId=WH-01&palletId=${palletId}`);
  expect(pallet.status).toBe('stored');
  expect(history[0]).toMatchObject({ kind: 'putaway', to: pallet.placeId });
  await expect.poll(() => page.evaluate((id) => (window as unknown as Hook).warehoused.useStore.getState().interior?.places[id]?.palletId, pallet.placeId!)).toBe(palletId);
});

test('a delivery is received, and its differences wait for a decision', async ({ page }) => {
  test.setTimeout(process.env.CI ? 420_000 : 240_000);
  await signIn(page, 'manager');
  await post(page, 'demo/speed', { speed: 10 });
  // Differences are rare, so any site will do.
  let receipt: ReceiptDto | undefined;
  await expect.poll(async () => { receipt = (await fetched<ReceiptDto[]>(page, 'receipts')).find((r) => r.lines.some((l) => l.issue && l.issue !== 'damaged' && !l.resolution)); return !!receipt; }, { timeout: process.env.CI ? 330_000 : 190_000, intervals: [1000] }).toBe(true);
  await post(page, 'demo/speed', { speed: 1 });
  await page.keyboard.press('i');
  await page.getByRole('tabpanel').getByRole('button', { name: new RegExp(receipt!.id) }).click();
  const panel = page.getByRole('region', { name: `${receipt!.id} details` }), accept = panel.getByRole('button', { name: /^Accept count/ }).first();
  await expect(panel).toContainText('to decide');
  const line = receipt!.lines.find((l) => l.issue && l.issue !== 'damaged' && !l.resolution)!;
  await accept.click();
  await expect(page.getByText('Counted quantity accepted')).toBeVisible();
  const after = await fetched<ReceiptDto>(page, `receipts/${receipt!.id}`);
  expect(after.lines.find((l) => l.palletId === line.palletId)?.resolution).toBe('accepted');
});

test('a manager sets up an aisle, but not against the stock in it', async ({ page }) => {
  await signIn(page, 'manager');
  await page.keyboard.press('i');
  await page.getByRole('region', { name: 'Millbrook DC details' }).getByRole('button', { name: 'Aisle CC' }).click();
  const panel = page.getByRole('region', { name: 'Aisle CC details' });
  await panel.getByLabel('Rack levels').selectOption('1');
  await expect(panel).toContainText('Move them first');
  await expect(panel.getByRole('button', { name: 'Apply change' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Undo' }).click();
  await panel.getByLabel('Preferred products').selectOption('slow');
  await panel.getByRole('button', { name: 'Apply change' }).click();
  await expect(page.getByText('Aisle CC was changed')).toBeVisible();
  expect((await fetched<AisleDto[]>(page, 'aisles')).find((a) => a.id === 'WH-01-CC')?.speed).toBe('slow');
});

test('a count finds missing goods, and a manager corrects the stock', async ({ page }) => {
  test.setTimeout(process.env.CI ? 420_000 : 150_000);
  await signIn(page, 'manager');
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByRole('button', { name: 'Miscount a position' }).click();
  const panel = page.getByRole('region', { name: /^CNT-\d+ details/ });
  await expect(panel).toContainText('Hidden from the counter');
  const id = await panel.getByRole('heading', { level: 2 }).innerText();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /Stock control/ }).click();
  await page.getByRole('tabpanel').getByRole('button', { name: new RegExp(id) }).click();
  await post(page, 'demo/speed', { speed: 10 });
  await expect(panel).toContainText('Needs a decision', { timeout: process.env.CI ? 300_000 : 100_000 });
  await post(page, 'demo/speed', { speed: 1 });
  const count = await fetched<CountDto>(page, `counts/${id}`);
  expect(count.counted).toBeLessThan(count.expected!);
  await panel.getByRole('button', { name: 'Correct the stock' }).click();
  await expect(page.getByText(`${id} was approved, the stock is corrected`)).toBeVisible();
  await expect(panel).toContainText('Approved');
  expect((await fetched<PalletDto>(page, `pallets/${count.palletId}`)).units).toBe(count.counted);
  expect((await fetched<MovementDto[]>(page, `movements?siteId=WH-01&palletId=${count.palletId}`))[0]).toMatchObject({ kind: 'adjust', unitDelta: count.counted! - count.expected! });
});

test('a damaged pallet is blocked, taken to quarantine and written off', async ({ page }) => {
  test.setTimeout(process.env.CI ? 420_000 : 150_000);
  await signIn(page, 'manager');
  await page.keyboard.press('i');
  await page.getByRole('region', { name: / details$/ }).getByRole('button', { name: 'Aisle DA' }).click();
  await page.getByRole('gridcell').getByRole('button', { name: /^(?!.*(: free|on its way)).+$/ }).first().click();
  await page.getByRole('region', { name: /^[DCF][A-J]\d{4} details$/ }).getByRole('button', { name: /^PAL-/ }).click();
  const panel = page.getByRole('region', { name: / details$/ });
  await expect(panel.locator('h2 + p')).toHaveText(/^PAL-/);
  const palletId = (await panel.locator('h2 + p').innerText()).split(' ')[0]!;
  await panel.getByRole('button', { name: 'Report damage' }).click();
  await panel.getByLabel('What is wrong with it?').fill('Two cases crushed');
  await panel.getByRole('button', { name: 'Block this pallet' }).click();
  await expect(page.getByText(`${palletId} is blocked and goes to quarantine`)).toBeVisible();
  await expect(panel).toContainText('Damaged: Two cases crushed');
  await post(page, 'demo/speed', { speed: 10 });
  await expect(panel).toContainText('In quarantine', { timeout: process.env.CI ? 300_000 : 100_000 });
  await post(page, 'demo/speed', { speed: 1 });
  await panel.getByRole('button', { name: 'Write off' }).click();
  await expect(page.getByText(`${palletId} was written off`)).toBeVisible();
  expect((await fetched<PalletDto>(page, `pallets/${palletId}`)).status).toBe('written_off');
  expect((await fetched<MovementDto[]>(page, `movements?siteId=WH-01&palletId=${palletId}`)).slice(0, 3).map((m) => m.kind)).toEqual(['write_off', 'quarantine', 'block']);
});

test('a viewer can look inside but not change anything there', async ({ page }) => {
  await signIn(page, 'viewer');
  await page.getByRole('button', { name: 'Look inside', exact: true }).click();
  await page.getByRole('region', { name: / details$/ }).getByRole('button', { name: 'Aisle DA' }).click();
  const grid = page.getByRole('grid');
  await expect(grid).toBeVisible();
  await expect(page.getByLabel('Rack levels')).toHaveCount(0);
  // The rack front works with the keyboard alone.
  await grid.getByRole('button').last().focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: /^DA\d\d01 details$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Count this position' })).toHaveCount(0);
  expect(await post(page, 'counts', { placeId: 'WH-01-DA0101' })).toBe(403);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Rack colours' })).toHaveCount(0);
});
