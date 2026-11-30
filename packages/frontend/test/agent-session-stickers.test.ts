/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { agentControlPanels, isAgentControlPanel } from '@/utility/agent-control-embed.js';
import { agentSessionReviewEndpointMap, resolveAgentSessionReviewCall } from '@/utility/agent-session-review.js';

describe('agent session stickers panel wiring', () => {
	test('stickers is an embeddable control panel', () => {
		expect(isAgentControlPanel('stickers')).toBe(true);
	});

	test('host script panel whitelist stays in sync with agentControlPanels', () => {
		const source = readFileSync(resolve(__dirname, '../../backend/assets/agent-control-embed.js'), 'utf8');
		const match = source.match(/const panels = new Set\(\[([^\]]+)\]\)/);
		expect(match).not.toBeNull();
		const hostPanels = [...match![1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
		expect([...hostPanels].sort()).toEqual([...agentControlPanels].sort());
	});

	test('review mode mirrors the read endpoint and still rejects the write endpoint', () => {
		expect(agentSessionReviewEndpointMap['agents/sessions/sticker-list']).toBe('admin/agents/governance/session-review/sticker-list');
		expect(resolveAgentSessionReviewCall('agents/sessions/sticker-list', { sessionId: 's1' }, 's1')?.endpoint)
			.toBe('admin/agents/governance/session-review/sticker-list');
		expect(resolveAgentSessionReviewCall('agents/sessions/update', { sessionId: 's1', stickerEnabled: false }, 's1')).toBeNull();
	});
});
