/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 服务端对「凭证无效」的统一错误码（令牌被撤销、账号已删除、数据库被重建等）。 */
export const AUTHENTICATION_FAILED_CODE = 'AUTHENTICATION_FAILED';

/**
 * 该次请求的凭证无效时，是否应当让当前账号自动退出登录。
 *
 * 只在「请求带的正是当前登录账号的令牌」时才退出：
 * - 调用方显式传入别的令牌（多账号切换时探测其他账号）失败，不能顺带踢掉当前账号；
 * - 托管控制台的运行时令牌（嵌入模式）不属于登录态，交给嵌入协议自行处理；
 * - 没有登录态时无需处理。
 */
export function shouldSignOutOnInvalidSession(
	error: { code?: string } | null | undefined,
	ctx: { signedInToken: string | null; requestToken: string | null | undefined; usingEmbedRuntimeToken: boolean },
): boolean {
	if (error?.code !== AUTHENTICATION_FAILED_CODE) return false;
	if (ctx.signedInToken == null || ctx.usingEmbedRuntimeToken) return false;
	return ctx.requestToken === ctx.signedInToken;
}
