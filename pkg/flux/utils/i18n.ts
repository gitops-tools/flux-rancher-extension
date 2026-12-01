import { useStore } from 'vuex';

export type Translate = (key: string, args?: Record<string, unknown>) => string;

/** Non-escaping `t` for `<script setup>` components (shell's global `t` double-escapes in mustaches). */
export function useTranslation(): Translate {
  const store = useStore();

  return (key, args) => store.getters['i18n/t'](key, args);
}
