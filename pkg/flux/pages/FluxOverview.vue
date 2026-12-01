<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { useRoute } from 'vue-router';
import Banner from '@components/Banner/Banner.vue';
import BadgeState from '@components/BadgeState/BadgeState.vue';
import { useTranslation } from '../utils/i18n';
import { fluxControllers } from '../utils/flux';

const FLUX_INSTALL_URL = 'https://fluxcd.io/flux/installation/';

const t = useTranslation();
const store = useStore();
const route = useRoute();

/** `canList` reads the user's schemas and throws until they have loaded, so treat that as "no". */
const canList = (type: string): boolean => {
  try {
    return !!store.getters['cluster/canList'](type);
  } catch {
    return false;
  }
};

const controllers = computed(() => fluxControllers(canList));
const anyAvailable = computed(() => controllers.value.some((c) => c.available.length));
const missing = computed(() => controllers.value.filter((c) => !c.installed));

/** Link to a type's list page. Types are the only thing the user can open from here. */
const listRoute = (type: string) => ({
  name:   'c-cluster-product-resource',
  params: {
    cluster: route.params.cluster, product: 'flux', resource: type
  }
});

/** `source.toolkit.fluxcd.io.gitrepository` -> `gitrepository`; the list page's title is the kind. */
const kind = (type: string) => type.split('.').pop() as string;
</script>

<template>
  <div class="flux-overview">
    <h1>{{ t('flux.overview.title') }}</h1>

    <div
      v-if="!anyAvailable"
      class="empty-state"
      data-testid="flux-not-available"
    >
      <h2>{{ t('flux.overview.empty.title') }}</h2>
      <p>{{ t('flux.overview.empty.description') }}</p>
      <p class="text-muted">
        {{ t('flux.overview.empty.permissions') }}
      </p>
      <a
        :href="FLUX_INSTALL_URL"
        target="_blank"
        rel="noopener noreferrer nofollow"
        class="btn role-primary"
      >{{ t('flux.overview.empty.cta') }}</a>
    </div>

    <template v-else>
      <Banner
        v-if="missing.length"
        color="info"
        data-testid="flux-partial"
      >
        {{ t('flux.overview.partial', { controllers: missing.map((c) => c.name).join(', ') }) }}
      </Banner>

      <ul class="controllers">
        <li
          v-for="c in controllers"
          :key="c.name"
          :data-testid="`flux-controller-${ c.name }`"
        >
          <div class="controller-header">
            <span class="controller-name">{{ c.name }}</span>
            <BadgeState
              :color="c.installed ? 'bg-success' : c.available.length ? 'bg-warning' : 'bg-info'"
              :label="t(c.installed ? 'flux.overview.status.available' : c.available.length ? 'flux.overview.status.partial' : 'flux.overview.status.unavailable')"
            />
          </div>
          <ul class="types">
            <li
              v-for="type in c.types"
              :key="type"
            >
              <router-link
                v-if="c.available.includes(type)"
                :to="listRoute(type)"
              >
                {{ kind(type) }}
              </router-link>
              <span
                v-else
                class="text-muted"
              >{{ kind(type) }}</span>
            </li>
          </ul>
        </li>
      </ul>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.flux-overview {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 72px;
  text-align: center;
}

.controllers {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;

  > li {
    border: 1px solid var(--border);
    border-radius: var(--border-radius);
    padding: 16px;
  }
}

.controller-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}

.controller-name {
  font-weight: bold;
}

.types {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}
</style>
