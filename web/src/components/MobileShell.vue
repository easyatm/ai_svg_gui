<script setup lang="ts">
import { computed } from 'vue';

export type MobileDevicePreset = 'default' | 'iphone15' | 'iphonese' | 'promax' | 'android' | 'frameless';

const props = defineProps<{
  preset: MobileDevicePreset;
  projectViewport: string;
}>();

const presetConfig = computed(() => {
  switch (props.preset) {
    case 'iphone15':
      return { width: 390, height: 844, label: 'iPhone 15', notch: true };
    case 'iphonese':
      return { width: 375, height: 667, label: 'iPhone SE', notch: false };
    case 'promax':
      return { width: 430, height: 932, label: 'iPhone 15 Pro Max', notch: true };
    case 'android':
      return { width: 360, height: 800, label: 'Android 通用', notch: false };
    case 'frameless':
      return { width: 0, height: 0, label: '无边框', notch: false };
    default: {
      const m = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(props.projectViewport || '390x844');
      const w = m ? Number(m[1]) : 390;
      const h = m ? Number(m[2]) : 844;
      return { width: w, height: h, label: `项目默认 (${w}×${h})`, notch: w >= 380 };
    }
  }
});
</script>

<template>
  <div v-if="preset === 'frameless'" class="bg-white rounded-lg shadow-[0_8px_30px_rgba(0,0,0,0.08)] border border-[#D8DCE3] overflow-hidden">
    <slot />
  </div>

  <div
    v-else
    class="relative bg-[#1F2329] rounded-[42px] p-[12px] shadow-[0_20px_50px_rgba(15,23,42,0.22)] border-[2px] border-[#374151] select-none"
  >
    <!-- 灵动岛 / 听筒 -->
    <div
      v-if="presetConfig.notch"
      class="absolute top-[20px] left-1/2 -translate-x-1/2 w-[92px] h-[20px] bg-[#111827] rounded-full z-20 pointer-events-none flex items-center justify-end pr-2"
    >
      <span class="w-2 h-2 rounded-full bg-[#1E293B] border border-[#334155]" />
    </div>
    <div
      v-else
      class="absolute top-[16px] left-1/2 -translate-x-1/2 w-[52px] h-[5px] bg-[#374151] rounded-full z-20 pointer-events-none"
    />

    <!-- 屏幕视口 -->
    <div
      class="bg-white rounded-[32px] overflow-auto relative"
      :style="{
        width: `${presetConfig.width}px`,
        maxHeight: `${presetConfig.height}px`,
        minHeight: `${Math.min(presetConfig.height, 600)}px`
      }"
    >
      <slot />
    </div>

    <!-- 底部 Home Bar -->
    <div class="mt-2 flex justify-center">
      <div class="w-[108px] h-[4px] bg-[#4B5563] rounded-full" />
    </div>
  </div>
</template>
