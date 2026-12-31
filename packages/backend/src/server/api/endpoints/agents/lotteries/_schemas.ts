/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const lotteryStatusEnum = ['scheduled', 'active', 'ended', 'stopped'] as const;

export const lotteryPrizeResSchema = {
	type: 'object',
	optional: false,
	nullable: false,
	properties: {
		id: { type: 'string', optional: false, nullable: false },
		tierOrder: { type: 'integer', optional: false, nullable: false },
		tierName: { type: 'string', optional: false, nullable: false },
		prizeLabel: { type: 'string', optional: false, nullable: true },
		creditAmount: { type: 'number', optional: false, nullable: false },
		totalQuantity: { type: 'integer', optional: false, nullable: false },
		remainingQuantity: { type: 'integer', optional: false, nullable: false },
		drawnQuantity: { type: 'integer', optional: false, nullable: false },
	},
} as const;

export const myLotteryEntryResSchema = {
	type: 'object',
	optional: false,
	nullable: true,
	properties: {
		enteredAt: { type: 'string', optional: false, nullable: true },
		dismissedAt: { type: 'string', optional: false, nullable: true },
		drawnAt: { type: 'string', optional: false, nullable: true },
		prizeId: { type: 'string', optional: false, nullable: true },
		tierOrder: { type: 'integer', optional: false, nullable: true },
		tierName: { type: 'string', optional: false, nullable: true },
		prizeLabel: { type: 'string', optional: false, nullable: true },
		creditAmount: { type: 'number', optional: false, nullable: true },
	},
} as const;

export const publicLotteryResSchema = {
	type: 'object',
	optional: false,
	nullable: false,
	properties: {
		id: { type: 'string', optional: false, nullable: false },
		name: { type: 'string', optional: false, nullable: false },
		description: { type: 'string', optional: false, nullable: false },
		startsAt: { type: 'string', optional: false, nullable: false },
		endsAt: { type: 'string', optional: false, nullable: false },
		stoppedAt: { type: 'string', optional: false, nullable: true },
		status: { type: 'string', enum: lotteryStatusEnum, optional: false, nullable: false },
		totalPrizes: { type: 'integer', optional: false, nullable: false },
		remainingPrizes: { type: 'integer', optional: false, nullable: false },
		winnerCount: { type: 'integer', optional: false, nullable: false },
		enteredCount: { type: 'integer', optional: false, nullable: false },
		prizes: { type: 'array', optional: false, nullable: false, items: lotteryPrizeResSchema },
		myEntry: myLotteryEntryResSchema,
		createdAt: { type: 'string', optional: false, nullable: false },
	},
} as const;

export const adminLotteryResSchema = {
	type: 'object',
	optional: false,
	nullable: false,
	properties: {
		...publicLotteryResSchema.properties,
		dismissedCount: { type: 'integer', optional: false, nullable: false },
		totalCreditConfigured: { type: 'number', optional: false, nullable: false },
		totalCreditIssued: { type: 'number', optional: false, nullable: false },
		createdBy: { type: 'object', ref: 'UserLite', optional: false, nullable: true },
		stoppedBy: { type: 'object', ref: 'UserLite', optional: false, nullable: true },
	},
} as const;

export const lotteryPrizeInputParamSchema = {
	type: 'object',
	properties: {
		tierOrder: { type: 'integer', minimum: 1, maximum: 100 },
		tierName: { type: 'string', minLength: 1, maxLength: 64 },
		prizeLabel: { type: 'string', maxLength: 120, nullable: true },
		creditAmount: { type: 'number', minimum: 0.01, maximum: 100000 },
		totalQuantity: { type: 'integer', minimum: 1, maximum: 100000 },
	},
	required: ['tierName', 'creditAmount', 'totalQuantity'],
} as const;
