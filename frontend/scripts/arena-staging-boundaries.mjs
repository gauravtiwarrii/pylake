import assert from 'node:assert/strict';
import fs from 'node:fs';
import { browser, login, api } from './arena-staging-client.mjs';

const forbidden = new Set(['reference_sql', 'reference_config', 'reference_plan',
  'protected_cases', 'grading_asset_sha256', 'evaluation_seed', 'claim_token']);
function assertPublic(value) {
  if (Array.isArray(value)) return value.forEach(assertPublic);
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    assert.ok(!forbidden.has(key), 'Private grading key in learner response');
    assertPublic(child);
  }
}

try {
  const { context, page } = await login('learner');
  const catalog = await api(page, 'missions');
  assert.equal(catalog.status, 200);
  assertPublic(catalog.data);
  assert.equal(catalog.data.execution.enabled, true);
  assert.deepEqual([...catalog.data.execution.mission_slugs].sort(),
    ['customer-retention-sql', 'payment-duplicate-audit']);
  const unavailable = catalog.data.missions.find(mission =>
    !catalog.data.execution.mission_slugs.includes(mission.slug));
  assert.ok(unavailable, 'Expected an unapproved mission for the admission check');
  await page.goto('https://staging-pylake.hellogaurav.me/arena/missions/' + unavailable.slug,
    { waitUntil: 'networkidle' });
  await page.getByText('This mission is not enabled for controlled staging execution. Drafts remain available.',
    { exact: true }).waitFor();
  for (const name of ['Run Code', 'Run Tests', 'Submit Solution']) {
    assert.equal(await page.getByRole('button', { name, exact: true }).isDisabled(), true);
  }
  assert.equal((await api(page, 'authoring/drafts')).status, 403);
  const report = { catalog_private_key_check: true, catalog_missions: catalog.data.missions.length,
    unapproved_mission_buttons_disabled: true, learner_authoring_denied: true,
    scope: 'Catalog response and unapproved-mission UI; not a complete confidentiality audit' };
  fs.writeFileSync('.test-tmp/staging-boundaries-results.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  await context.close();
} finally { await browser.close(); }
