/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Keep the native channel name distinct from older clients using the broadcast-channel library.
const CHANNEL_NAME_PREFIX = 'native:';

export class TypedBroadcastChannel<T> {
	private readonly channel: BroadcastChannel | null;
	private readonly key: string;

	constructor(name: string) {
		this.key = `${CHANNEL_NAME_PREFIX}${name}`;
		try {
			this.channel = new BroadcastChannel(this.key);
		} catch {
			// Older WebKit and restricted WebViews may lack or deny BroadcastChannel.
			this.channel = null;
		}
	}

	public addEventListener(type: 'message', listener: (event: MessageEvent<T>) => void): void {
		if (this.channel) {
			this.channel.addEventListener(type, listener);
			return;
		}
		window.addEventListener('storage', event => {
			if (event.key !== this.key || event.newValue == null || event.storageArea !== localStorage) return;
			let data: T;
			try {
				data = JSON.parse(event.newValue);
			} catch {
				return;
			}
			listener(new MessageEvent<T>(type, { data }));
		});
	}

	public postMessage(message: T): void {
		if (this.channel) {
			this.channel.postMessage(message);
			return;
		}
		try {
			localStorage.setItem(this.key, JSON.stringify(message));
			localStorage.removeItem(this.key);
		} catch {
			// Cross-tab sync is optional; local settings must still be saved.
		}
	}
}
