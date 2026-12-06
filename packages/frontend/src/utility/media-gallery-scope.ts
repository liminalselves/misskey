/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { inject, provide } from 'vue';
import type { InjectionKey } from 'vue';
import type { Content } from '@/components/MkLightbox.item.vue';

/**
 * 聊天时间线（私信、群组、智能体会话）的「图集范围」：
 * 范围内每个 MkMediaList 登记自己，打开灯箱时按版面位置合并成一个列表，
 * 这样在灯箱里左右切换即可浏览时间线上的前后图片，而不是只看当前这一条消息的图片。
 */
export type MediaGalleryMember = {
	/** 成员根元素，用于按版面位置排序；未挂载时返回 null */
	getEl: () => HTMLElement | null;
	/** 成员当前可进入灯箱的内容，以及其中已展开（非敏感遮罩）的内容 id */
	build: () => { contents: Content[]; revealedIds: string[] };
};

export type MediaGalleryScope = {
	register: (member: MediaGalleryMember) => () => void;
	/** 按版面从上到下（即聊天从旧到新）排序的成员 */
	sortedMembers: () => MediaGalleryMember[];
};

const mediaGalleryScopeKey: InjectionKey<MediaGalleryScope> = Symbol('mediaGalleryScope');

export function createMediaGalleryScope(): MediaGalleryScope {
	const members = new Set<MediaGalleryMember>();
	return {
		register(member) {
			members.add(member);
			return () => {
				members.delete(member);
			};
		},
		sortedMembers() {
			// 时间线可能用 column-reverse 排布，DOM 顺序不等于视觉顺序，所以按实际位置排序
			const placed: { member: MediaGalleryMember; top: number; left: number }[] = [];
			for (const member of members) {
				const el = member.getEl();
				if (el == null || !el.isConnected) continue;
				const rect = el.getBoundingClientRect();
				if (rect.width === 0 && rect.height === 0) continue; // display:none 等不可见的成员不参与
				placed.push({ member, top: rect.top, left: rect.left });
			}
			placed.sort((a, b) => a.top - b.top || a.left - b.left);
			return placed.map(p => p.member);
		},
	};
}

/** 在时间线所在页面的 setup 中调用 */
export function provideMediaGalleryScope(): MediaGalleryScope {
	const scope = createMediaGalleryScope();
	provide(mediaGalleryScopeKey, scope);
	return scope;
}

export function useMediaGalleryScope(): MediaGalleryScope | null {
	return inject(mediaGalleryScopeKey, null);
}
