<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: number;
  }>(),
  {
    size: 28
  }
);
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    :width="size"
    :height="size"
    class="shrink-0 block"
    aria-label="SVG Studio Logo"
  >
    <defs>
      <linearGradient id="brandStudioBg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#1E90FF" />
        <stop offset="55%" stop-color="#007AFF" />
        <stop offset="100%" stop-color="#0051D5" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#brandStudioBg)" />
    <rect x="13" y="15" width="38" height="34" rx="7" fill="none" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="2" />
    <path
      d="M21 41 C21 28, 43 36, 43 23"
      fill="none"
      stroke="#FFFFFF"
      stroke-width="4.5"
      stroke-linecap="round"
    />
    <rect x="16.5" y="37.5" width="9" height="9" rx="2.5" fill="#FFFFFF" />
    <rect x="38.5" y="17.5" width="9" height="9" rx="2.5" fill="#FFFFFF" />
    <circle cx="32" cy="32" r="3" fill="#7DD3FC" stroke="#FFFFFF" stroke-width="1.5" />
    <path
      d="M49 9 L50.7 13.3 L55 15 L50.7 16.7 L49 21 L47.3 16.7 L43 15 L47.3 13.3 Z"
      fill="#E0F2FE"
    />
  </svg>
</template>
