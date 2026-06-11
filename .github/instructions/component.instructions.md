---
applyTo: "**/*.vue"
---
# Project coding standards for Vue SFCs

* Vue Single-File Components combine TypeScript, HTML, and CSS in one file. That means anything you do in a `*.vue` file has to follow the rules for its inner layers too: `<script>` → [code.instructions.md](code.instructions.md), `<template>` → [markup.instructions.md](markup.instructions.md), `<style>` → [styles.instructions.md](styles.instructions.md).
* **No `App`/domain prefix on SFC names.** A `view-header` design becomes `ViewHeader.vue`, not `AppViewHeader.vue`.
* **Default slot vs. named slots.** If a component has one replaceable region, expose it as the default `<slot />`. Use named slots only when there are multiple distinct regions.

## Nuxt projects only

This section applies only when the project is Nuxt-based; in plain Vue projects keep it so it travels with the template.

* Use the nuxt MCP for Nuxt documentation. Alternatively, use <https://nuxt.com/llms.txt> and the current-major Nuxt docs.
* Nuxt auto-imports Vue Composition API functions, Nuxt composables, and project components/composables/utils — do **not** import these explicitly:
  * **Vue Composition API**: `ref`, `reactive`, `computed`, `watch`, `watchEffect`, `isRef`, `unref`, etc.
  * **Vue lifecycle hooks**: `onMounted`, `onBeforeMount`, `onUnmounted`, `onUpdated`, etc.
  * **Nuxt composables**: `useRoute`, `useRouter`, `useFetch`, `useNuxtData`, `useNuxtApp`, `useRuntimeConfig`, `useState`, `useAsyncData`, etc.
  * **Components / composables / utils from `app/`**: automatically available throughout the app.
  * Only import from third-party packages, or via `#imports` for clarification (rarely needed). See the [Nuxt auto-imports docs](https://nuxt.com/docs/4.x/guide/concepts/auto-imports).
