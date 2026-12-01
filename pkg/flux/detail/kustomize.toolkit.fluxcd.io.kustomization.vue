<!-- eslint-disable vue/multi-word-component-names -->
<script setup lang="ts">
import { Json } from '../utils/flux';
import FluxDetail from '../components/FluxDetail.vue';

defineProps<{ value: Json }>();
</script>

<template>
  <FluxDetail :value="value" />
</template>
