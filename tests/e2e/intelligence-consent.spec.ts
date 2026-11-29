import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createLegacyAccount } from './legacy-fixture';

test.use({ viewport: { width: 393, height: 852 }, actionTimeout: 10_000 });

test('uses the server AI provider without provider or consent controls', async ({
  page,
  context,
}) => {
  const created = await createLegacyAccount(context.request, {
    name: 'Synthetic provider default QA',
    email: randomUUID() + '@example.test',
    password: randomUUID(),
  });
  expect(created.ok(), await created.text()).toBe(true);

  await page.route('**/api/intelligence/status', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ provider: 'anthropic', available: ['anthropic'] }),
    }),
  );
  const rows: Record<string, unknown>[] = [];
  await page.route('**/api/intelligence/history', (route) => route.fulfill({ json: rows }));
  await page.route('**/api/intelligence/stream', (route) => {
    const { prompt, requestedProvider, externalConsent } = route.request().postDataJSON();
    expect(requestedProvider).toBe('anthropic');
    expect(externalConsent).toBe(true);
    const answer = 'Mình có thể giúp bạn phân tích khoản vay.';
    const id = randomUUID();
    rows.push({
      id,
      prompt,
      answer,
      provider: 'anthropic',
      createdAt: new Date().toISOString(),
      simulationId: null,
      blocks: [],
    });
    const events = [
      { type: 'meta', provider: 'anthropic' },
      { type: 'delta', text: answer },
      { type: 'done', turnId: id },
    ];
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: events.map((event) => 'data: ' + JSON.stringify(event) + '\n\n').join(''),
    });
  });

  await page.goto('/assistant');
  await expect(page.getByRole('button', { name: 'Gửi', exact: true })).toBeDisabled();
  await expect(page.getByText(/Đã chọn AI bên ngoài/)).toHaveCount(0);
  await expect(page.getByRole('switch')).toHaveCount(0);
  await expect(page.getByText(/AI bên ngoài nhận số liệu cần để phân tích/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Nguồn và công cụ' }).click();
  await page.getByRole('button', { name: 'Dữ liệu của bạn' }).click();
  await expect(page.getByRole('switch')).toHaveCount(0);
  await expect(page.getByText('Chưa có lịch sử trò chuyện.')).toBeVisible();
  await expect(page.getByText(/dịch vụ AI bên ngoài/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Đóng' }).click();

  const prompt = 'So sánh khoản vay 50 triệu trong 12 và 24 tháng.';
  await page.getByRole('textbox', { name: 'Bạn đang cân nhắc khoản vay nào?' }).fill(prompt);
  await expect(page.getByRole('button', { name: 'Gửi', exact: true })).toBeEnabled();
  const sent = page.waitForRequest('**/api/intelligence/stream');
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  const request = await sent;
  expect(request.postDataJSON()).toMatchObject({
    requestedProvider: 'anthropic',
    externalConsent: true,
  });
  await expect(page.getByText(prompt, { exact: true })).toBeVisible();
  await expect(page.getByText('Mô phỏng cục bộ', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Nguồn và công cụ' }).click();
  await page.getByRole('button', { name: 'Dữ liệu của bạn' }).click();
  await expect(page.getByRole('button', { name: 'Xóa lịch sử phân tích' })).toBeVisible();
  await expect(page.getByText('Chưa có lịch sử trò chuyện.')).toHaveCount(0);
});
