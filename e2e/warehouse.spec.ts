import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { dockedPose, parseDockId, siteLayout, toWorld, type AisleDto, type AuditDto, type CountDto, type DockDto, type MovementDto, type PalletDto, type PlaceDto, type ReceiptDto, type Snapshot, type VisitDto } from '@warehoused/contracts';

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

test('an operator reassigns a truck and every view agrees', async ({ page }) => {
  await signIn(page, 'admin');
  // Wait for a truck that can still be redirected, then freeze the yard around it.
  let found: { visit: VisitDto; free: DockDto } | undefined;
  await expect.poll(async () => {
    const { visits, docks } = await entities(page);
    for (const visit of visits.filter((v) => v.state === 'assigned')) {
      const free = docks.find((d) => d.siteId === visit.siteId && d.status === 'available');
      if (free) found = { visit, free };
    }
    return !!found;
  }, { timeout: 60_000, intervals: [150] }).toBe(true);
  expect(await post(page, 'demo/speed', { paused: true })).toBe(200);
  const { visit } = found!;

  await page.keyboard.press('/');
  await page.keyboard.type(visit.truckId);
  await page.getByRole('option', { name: visit.truckId }).first().click();
  const panel = page.getByRole('region', { name: `${visit.truckId} details` });
  await expect(panel).toBeVisible();
  const option = panel.getByRole('listitem').first(), bay = (await option.locator('p').first().innerText()).match(/Bay \d/)![0];
  await option.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(`${visit.truckId} is going to ${bay}`)).toBeVisible();
  await expect(panel.getByRole('button', { name: `${bay}, ${visit.siteId}` })).toBeVisible();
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
  await page.getByRole('tab', { name: /Forklifts/ }).click();
  await page.getByRole('tabpanel').getByRole('button').first().click();
  await expect(page.getByRole('region', { name: /FL-10 details/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recall to park' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Demo controls' })).toHaveCount(0);
  expect(await post(page, 'forklifts/FL-10/recall', { expectedVersion: 1 })).toBe(403);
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
  await expect(page.getByText(/Incident started on FL-/)).toBeVisible();
  await expect(page.getByRole('region', { name: /FL-\d+ details/ })).toContainText('Broken down');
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
  await expect(page.getByRole('button', { name: 'Switch site' })).toContainText('WH-01');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Password')).toBeVisible();
  expect(await page.evaluate(async () => (await fetch('/api/v1/auth/me')).status)).toBe(401);
});

const fetched = <T,>(page: Page, path: string) => page.evaluate(async (p) => (await fetch(`/api/v1/${p}`)).json(), path) as Promise<T>;
const ranks = ['WH-01', 'WH-02', 'WH-03', 'WH-04', 'WH-05'];

test('a pallet moved by hand shows the same place in the rack, the panel, the history and the 3D view', async ({ page }) => {
  test.setTimeout(process.env.CI ? 600_000 : 150_000);
  await signIn(page, 'manager');
  await page.keyboard.press('2');
  await page.keyboard.press('i');
  await expect(page.getByRole('region', { name: 'Rack colours' })).not.toContainText('Loading');
  await page.getByRole('region', { name: 'Millbrook DC details' }).getByRole('button', { name: 'Aisle H' }).click();
  // Frozen peas are stored in the frozen aisles only.
  const position = page.getByRole('gridcell').getByRole('button', { name: /Frozen Peas/ }).first();
  await position.click();
  await page.getByRole('region', { name: /, level \d details/ }).getByRole('button', { name: /^PAL-/ }).click();
  const panel = page.getByRole('region', { name: 'Frozen Peas 10 kg details' });
  await expect(panel.locator('h2 + p')).toHaveText(/^PAL-/);
  const palletId = (await panel.locator('h2 + p').innerText()).split(' ')[0]!;
  await panel.getByRole('button', { name: 'Choose another position' }).click();
  const option = panel.getByRole('listitem').filter({ hasText: 'Recommended' });
  await expect(option).toContainText('Frozen area');
  const target = (await option.locator('p').first().innerText()).replace('Recommended', '').trim();
  // The message is only there for a few seconds, so the wait starts before the click.
  await Promise.all([expect(page.getByText(`${palletId} goes to ${target}`)).toBeVisible(), option.getByRole('button', { name: 'Use' }).click()]);
  await post(page, 'demo/speed', { speed: 10 });
  await expect(panel.getByRole('button', { name: target })).toBeVisible({ timeout: 90_000 });
  await post(page, 'demo/speed', { speed: 1 });
  const pallet = await fetched<PalletDto>(page, `pallets/${palletId}`), history = await fetched<MovementDto[]>(page, `movements?siteId=WH-02&palletId=${palletId}`);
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
  await page.keyboard.press(String(ranks.indexOf(receipt!.siteId) + 1));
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
  await page.keyboard.press('3');
  await page.keyboard.press('i');
  await page.getByRole('region', { name: 'Frostvale Cold Store details' }).getByRole('button', { name: 'Aisle C' }).click();
  const panel = page.getByRole('region', { name: 'Aisle C details' });
  await panel.getByLabel('Temperature area').selectOption('frozen');
  await expect(panel).toContainText('Empty the aisle first');
  await expect(panel.getByRole('button', { name: 'Apply change' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Undo' }).click();
  await panel.getByLabel('Preferred products').selectOption('slow');
  await panel.getByRole('button', { name: 'Apply change' }).click();
  await expect(page.getByText('Aisle C was changed')).toBeVisible();
  expect((await fetched<AisleDto[]>(page, 'aisles')).find((a) => a.id === 'WH-03-C')?.speed).toBe('slow');
});

test('a count finds missing goods, and a manager corrects the stock', async ({ page }) => {
  test.setTimeout(process.env.CI ? 420_000 : 150_000);
  await signIn(page, 'manager');
  await page.keyboard.press('1');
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
  await page.keyboard.press('4');
  await page.keyboard.press('i');
  await page.getByRole('region', { name: / details$/ }).getByRole('button', { name: 'Aisle A' }).click();
  await page.getByRole('gridcell').getByRole('button', { name: /^(?!.*(: free|on its way)).+$/ }).first().click();
  await page.getByRole('region', { name: /, level \d details/ }).getByRole('button', { name: /^PAL-/ }).click();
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
  expect((await fetched<MovementDto[]>(page, `movements?siteId=WH-04&palletId=${palletId}`)).slice(0, 3).map((m) => m.kind)).toEqual(['write_off', 'quarantine', 'block']);
});

test('a viewer can look inside but not change anything there', async ({ page }) => {
  await signIn(page, 'viewer');
  await page.getByRole('button', { name: 'Look inside', exact: true }).click();
  await page.getByRole('region', { name: / details$/ }).getByRole('button', { name: 'Aisle A' }).click();
  const grid = page.getByRole('grid');
  await expect(grid).toBeVisible();
  await expect(page.getByLabel('Rack levels')).toHaveCount(0);
  // The rack front works with the keyboard alone.
  await grid.getByRole('button').last().focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: /level 1 details/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Count this position' })).toHaveCount(0);
  expect(await post(page, 'counts', { placeId: 'WH-01-A01-1' })).toBe(403);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Rack colours' })).toHaveCount(0);
});
