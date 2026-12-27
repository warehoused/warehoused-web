import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { dockedPose, parseDockId, siteLayout, toWorld, type AuditDto, type DockDto, type Snapshot, type VisitDto } from '@warehoused/contracts';

type Hook = { warehoused: { motion: { latest(id: string): { x: number; z: number } | null }; useStore: { getState(): { entities: { [K in keyof Snapshot['entities']]: Record<string, Snapshot['entities'][K][number]> } } } } };

async function signIn(page: Page, role: string) {
  const { users } = JSON.parse(readFileSync('.demo/e2e/demo-credentials.json', 'utf8')) as { users: { email: string; password: string; role: string }[] };
  const user = users.find((u) => u.role === role)!;
  await page.goto('/');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('status')).toContainText('Live', { timeout: 60_000 });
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

test('signing out ends the session', async ({ page }) => {
  await signIn(page, 'operator');
  await expect(page.getByRole('button', { name: 'Switch site' })).toContainText('WH-01');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Password')).toBeVisible();
  expect(await page.evaluate(async () => (await fetch('/api/v1/auth/me')).status)).toBe(401);
});
