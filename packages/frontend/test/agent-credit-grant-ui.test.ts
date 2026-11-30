/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import AgentsSettingsCreditGrants from '@/pages/admin/agents-settings-credit-grants.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';

vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: vi.fn(),
	formatApiError: (err: unknown) => err instanceof Error ? err.message : String(err),
}));
vi.mock('@/os.js', () => ({
	confirm: vi.fn(async () => ({ canceled: false })),
	alert: vi.fn(async () => {}),
}));
vi.mock('@/components/MkFolder.vue', () => ({
	default: { template: '<div><slot name="icon"/><slot name="label"/><slot/></div>' },
}));
vi.mock('@/components/MkInfo.vue', () => ({
	default: { template: '<div><slot/></div>' },
}));
vi.mock('@/components/MkButton.vue', () => ({
	default: {
		props: ['disabled', 'wait'],
		emits: ['click'],
		template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot/></button>',
	},
}));
vi.mock('@/components/MkInput.vue', () => ({
	default: {
		props: ['modelValue', 'type', 'placeholder'],
		emits: ['update:modelValue'],
		template: '<input :type="type || \'text\'" :placeholder="placeholder" :value="modelValue ?? \'\'" @input="$emit(\'update:modelValue\', type === \'number\' ? ($event.target.value === \'\' ? null : Number($event.target.value)) : $event.target.value)"/>',
	},
}));

const apiMock = vi.mocked(misskeyApi);
const confirmMock = vi.mocked(os.confirm);

async function fillFirstRow(container: Element, userRef = '@alice', amount = '12.5') {
	const userInput = container.querySelector('input[placeholder="@username 或用户 ID"]') as HTMLInputElement;
	const amountInput = container.querySelector('input[placeholder="0.00"]') as HTMLInputElement;
	await fireEvent.update(userInput, userRef);
	await fireEvent.update(amountInput, amount);
}

describe('agents-settings-credit-grants idempotency', () => {
	beforeEach(() => {
		apiMock.mockReset();
		confirmMock.mockClear();
	});

	afterEach(() => {
		cleanup();
	});

	test('reuses the same idempotencyKey when retrying after a request failure without edits, and rotates after editing', async () => {
		apiMock
			.mockRejectedValueOnce(new Error('network timeout'))
			.mockResolvedValueOnce({ results: [{ index: 0, ok: true, newBalance: 12.5 }], successCount: 1, failCount: 0 } as never);

		const { container, getByText } = render(AgentsSettingsCreditGrants);
		await fillFirstRow(container, '@alice', '12.5');

		await fireEvent.click(getByText(/发放 1 条/));
		await vi.waitFor(() => expect(apiMock).toHaveBeenCalledTimes(1));
		const firstKey = (apiMock.mock.calls[0]![1] as { idempotencyKey?: string }).idempotencyKey;
		expect(firstKey).toBeTruthy();

		// Retry without editing keeps the same idempotencyKey
		await fireEvent.click(getByText(/发放 1 条/));
		await vi.waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
		const retryKey = (apiMock.mock.calls[1]![1] as { idempotencyKey?: string }).idempotencyKey;
		expect(retryKey).toBe(firstKey);

		// Next submission after success gets a fresh idempotencyKey
		await fillFirstRow(container, '@bob', '5');
		apiMock.mockResolvedValueOnce({ results: [{ index: 0, ok: true, newBalance: 5 }], successCount: 1, failCount: 0 } as never);
		await fireEvent.click(getByText(/发放 1 条/));
		await vi.waitFor(() => expect(apiMock).toHaveBeenCalledTimes(3));
		const thirdKey = (apiMock.mock.calls[2]![1] as { idempotencyKey?: string }).idempotencyKey;
		expect(thirdKey).toBeTruthy();
		expect(thirdKey).not.toBe(firstKey);
	});

	test('rotates idempotencyKey when the admin edits a row after an error', async () => {
		apiMock
			.mockRejectedValueOnce(new Error('timeout'))
			.mockResolvedValueOnce({ results: [{ index: 0, ok: true, newBalance: 20 }], successCount: 1, failCount: 0 } as never);

		const { container, getByText } = render(AgentsSettingsCreditGrants);
		await fillFirstRow(container, '@alice', '12.5');

		await fireEvent.click(getByText(/发放 1 条/));
		await vi.waitFor(() => expect(apiMock).toHaveBeenCalledTimes(1));
		const firstKey = (apiMock.mock.calls[0]![1] as { idempotencyKey?: string }).idempotencyKey;

		// Editing row resets the key
		await fillFirstRow(container, '@alice', '20');
		await fireEvent.click(getByText(/发放 1 条/));
		await vi.waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
		const secondKey = (apiMock.mock.calls[1]![1] as { idempotencyKey?: string }).idempotencyKey;
		expect(secondKey).toBeTruthy();
		expect(secondKey).not.toBe(firstKey);
	});
});
