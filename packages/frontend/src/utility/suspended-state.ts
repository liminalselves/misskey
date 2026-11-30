/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 冻结详情在登录流程与 /suspended 页之间传递。导出令牌是短期凭证，只放 sessionStorage
 * （关闭标签页即失效），不写进 URL，避免进入历史记录与访问日志。
 */
export type SuspendedState = {
	username: string | null;
	reason: string | null;
	suspendedUntil: string | null;
	exportToken: string | null;
};

const STORAGE_KEY = 'suspendedState';

export function saveSuspendedState(state: SuspendedState): void {
	try {
		window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
	} catch {
		// 存储不可用时页面仍可展示（只是丢失状态后需要重新登录）
	}
}

export function loadSuspendedState(): SuspendedState | null {
	try {
		const raw = window.sessionStorage.getItem(STORAGE_KEY);
		if (raw == null) return null;
		const parsed = JSON.parse(raw) as Partial<SuspendedState>;
		return {
			username: typeof parsed.username === 'string' ? parsed.username : null,
			reason: typeof parsed.reason === 'string' ? parsed.reason : null,
			suspendedUntil: typeof parsed.suspendedUntil === 'string' ? parsed.suspendedUntil : null,
			exportToken: typeof parsed.exportToken === 'string' ? parsed.exportToken : null,
		};
	} catch {
		return null;
	}
}

export function clearSuspendedState(): void {
	try {
		window.sessionStorage.removeItem(STORAGE_KEY);
	} catch {
		// 忽略
	}
}

/** 登录被拒（账号冻结）时调用：保存详情并进入专用页。 */
export function openSuspendedPage(info: Partial<Omit<SuspendedState, 'username'>> | null | undefined, username?: string | null): void {
	saveSuspendedState({
		username: username ?? null,
		reason: info?.reason ?? null,
		suspendedUntil: info?.suspendedUntil ?? null,
		exportToken: info?.exportToken ?? null,
	});
	// 整页跳转：站内路由仍在访客外壳里，会多出「新用户注册」顶栏；冻结页应始终是独立的简洁版式
	window.location.assign('/suspended');
}
