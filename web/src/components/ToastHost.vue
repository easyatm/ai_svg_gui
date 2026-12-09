<script setup lang="ts">
import { useAppStore } from '../stores/appStore';

const appStore = useAppStore();
</script>

<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0 translate-y-3"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 translate-y-3"
  >
    <div
      v-if="appStore.toastVisible"
      class="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] bg-[#1F2329]/95 text-white text-xs px-4 py-2 rounded-full shadow-lg flex items-center gap-2 backdrop-blur-sm pointer-events-none"
    >
      <span
        class="w-2 h-2 rounded-full shrink-0"
        :class="{
          'bg-[#07C160]': appStore.toastType === 'success',
          'bg-[#EF4444]': appStore.toastType === 'error',
          'bg-[#007AFF]': appStore.toastType === 'info'
        }"
      />
      <span>{{ appStore.toastMessage }}</span>
    </div>
  </Transition>
</template>
