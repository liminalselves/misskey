<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="fetching && instances.length === 0"/>
		<MkError v-else-if="error && instances.length === 0" @retry="refresh"/>
		<div v-else-if="instances.length === 0" class="_panel" :class="$style.empty">
			<i class="ti ti-planet"></i>
			<span>暂无活跃联邦实例</span>
		</div>
		<div v-else :class="$style.content">
			<div :class="$style.instances">
				<MkA
					v-for="instance in instances"
					:key="instance.id"
					v-tooltip.mfm.noDelay="`${instance.name || instance.host}\n${instance.host}\n${instance.softwareName || ''} ${instance.softwareVersion || ''}`.trim()"
					:to="`/instance-info/${instance.host}`"
					:class="$style.instance"
				>
					<MkInstanceCardMini :instance="instance"/>
				</MkA>
			</div>
			<MkA to="/admin/federation" :class="$style.moreLink" class="_link">
				查看全部实例 <i class="ti ti-arrow-right"></i>
			</MkA>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import * as Misskey from 'misskey-js';
import { useInterval } from '@@/js/use-interval.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkInstanceCardMini from '@/components/MkInstanceCardMini.vue';
import { prefer } from '@/preferences.js';

const instances = ref<Misskey.entities.FederationInstance[]>([]);
const fetching = ref(false);
const error = ref(false);
let reqSeq = 0;

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	fetching.value = true;
	error.value = false;
	try {
		const fetchedInstances = await misskeyApi('federation/instances', {
			sort: '+latestRequestReceivedAt',
			limit: 6,
		});
		if (seq === reqSeq) {
			instances.value = fetchedInstances;
		}
	} catch {
		if (seq === reqSeq) {
			error.value = true;
		}
	} finally {
		if (seq === reqSeq) {
			fetching.value = false;
		}
	}
}

defineExpose({ refresh });

useInterval(refresh, 1000 * 60, {
	immediate: true,
	afterMounted: true,
});
</script>

<style lang="scss" module>
.content {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.empty {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 20px 12px;
	font-size: 0.9em;
	opacity: 0.65;
}

.instances {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(180px, 100%), 1fr));
	grid-gap: 10px;
}

.instance:hover {
	text-decoration: none;
}

.moreLink {
	display: inline-flex;
	align-items: center;
	justify-content: flex-end;
	gap: 4px;
	font-size: 0.84em;
}
</style>
