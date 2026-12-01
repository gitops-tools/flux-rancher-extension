<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import DetailPage from '@shell/components/Resource/Detail/Page.vue';
import Masthead from '@shell/components/Resource/Detail/Masthead/index.vue';
import { useDefaultMastheadProps } from '@shell/components/Resource/Detail/Masthead/composable';
import ResourceTabs from '@shell/components/form/ResourceTabs/index.vue';
import Tab from '@shell/components/Tabbed/Tab.vue';
import SortableTable from '@shell/components/SortableTable/index.vue';
import IdentifyingInformation, { Row } from '@shell/components/Resource/Detail/Metadata/IdentifyingInformation/index.vue';
import { useTranslation } from '../utils/i18n';
import { parseInventoryEntry, InventoryEntry, Json, Verification } from '../utils/flux';

const props = defineProps<{ value: Json }>();

const t = useTranslation();
const store = useStore();
const resource = props.value;
const mastheadProps = useDefaultMastheadProps(resource);
const schema = computed(() => store.getters['cluster/schemaFor'](resource.type));

/** Optional, kind-specific rows are skipped when the getter is absent or empty. */
const OPTIONAL_ROWS: { getter: string; labelKey: string }[] = [
  { getter: 'fluxSource', labelKey: 'flux.detail.source' },
  { getter: 'fluxUrl', labelKey: 'flux.detail.url' },
  { getter: 'fluxRef', labelKey: 'flux.detail.ref' },
  { getter: 'fluxPath', labelKey: 'flux.detail.path' },
  { getter: 'fluxChart', labelKey: 'flux.detail.chart' },
  { getter: 'fluxChartVersion', labelKey: 'flux.detail.chartVersion' },
  { getter: 'fluxRepoType', labelKey: 'flux.detail.repoType' },
];

const rows = computed<Row[]>(() => {
  const optional = OPTIONAL_ROWS
    .filter(({ getter }) => !!resource[getter])
    .map(({ getter, labelKey }) => ({ label: t(labelKey), value: resource[getter] }));

  const v = resource.fluxVerification as Verification | undefined;
  const verified: Row[] = v && v.state !== 'none' ? [{
    label: t('flux.detail.verification'),
    value: [t(`flux.verification.${ v.state }`), v.method ? `(${ v.method })` : ''].join(' ').trim()
  }] : [];

  return [
    ...optional,
    ...verified,
    { label: t('flux.detail.revision'), value: resource.fluxRevision },
    { label: t('flux.detail.interval'), value: resource.fluxInterval },
    { label: t('flux.detail.suspended'), value: resource.isSuspended ? t('generic.yes') : t('generic.no') },
  ];
});

const inventory = computed<InventoryEntry[]>(() => (resource.status?.inventory?.entries || [])
  .map(parseInventoryEntry)
  .filter((e: InventoryEntry | null): e is InventoryEntry => !!e));

const inventoryHeaders = [
  {
    name: 'kind', labelKey: 'flux.inventory.kind', value: 'kind', sort: 'kind'
  },
  {
    name: 'name', labelKey: 'flux.inventory.name', value: 'name', sort: 'name'
  },
  {
    name: 'namespace', labelKey: 'flux.inventory.namespace', value: 'namespace', sort: 'namespace', dashIfEmpty: true
  },
  {
    name: 'group', labelKey: 'flux.inventory.group', value: 'group', sort: 'group', dashIfEmpty: true
  },
];
</script>

<template>
  <DetailPage>
    <template #top-area>
      <Masthead v-bind="mastheadProps" />
    </template>
    <template #bottom-area>
      <ResourceTabs
        :value="resource"
        :schema="schema"
      >
        <Tab
          name="flux-details"
          label-key="flux.detail.title"
          :weight="10"
        >
          <IdentifyingInformation :rows="rows" />
        </Tab>
        <Tab
          v-if="resource.status?.inventory"
          name="flux-inventory"
          label-key="flux.inventory.title"
          :weight="9"
        >
          <SortableTable
            :rows="inventory"
            :headers="inventoryHeaders"
            key-field="name"
            :table-actions="false"
            :row-actions="false"
            :search="true"
            default-sort-by="kind"
          />
        </Tab>
      </ResourceTabs>
    </template>
  </DetailPage>
</template>
