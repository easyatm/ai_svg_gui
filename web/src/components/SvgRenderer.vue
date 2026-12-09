<script setup lang="ts">
import { computed, ref } from 'vue';
import { resolveClientSvgHref, sanitizeSvg } from '../utils/svgSanitizer';

const props = withDefaults(
  defineProps<{
    svgContent: string;
    currentPath?: string;
    highlightHotspots?: boolean;
    interactive?: boolean;
    fitContainer?: boolean;
  }>(),
  {
    currentPath: '',
    highlightHotspots: false,
    interactive: true,
    fitContainer: false
  }
);

const emit = defineEmits<{
  (e: 'navigate', targetPath: string, rawHref: string): void;
  (e: 'back'): void;
}>();

const containerRef = ref<HTMLElement | null>(null);

const cleanSvg = computed(() => {
  const sanitized = sanitizeSvg(props.svgContent);
  if (!props.fitContainer || !sanitized) return sanitized;
  // 在缩略图/平铺模式下让根 <svg> 自适应父容器宽高
  return sanitized.replace(/<svg(\s[^>]*)?>/i, (full) => {
    const cleaned = full
      .replace(/\swidth\s*=\s*["'][^"']*["']/gi, '')
      .replace(/\sheight\s*=\s*["'][^"']*["']/gi, '');
    return cleaned.replace(/>$/, ' width="100%" height="100%">');
  });
});

function handleClick(event: MouseEvent) {
  if (!props.interactive) return;
  const target = event.target as Element | null;
  if (!target) return;

  // 1. 优先检测 data-action="back"
  const backEl = target.closest('[data-action="back"]');
  if (backEl) {
    event.preventDefault();
    event.stopPropagation();
    emit('back');
    return;
  }

  // 2. 检测 <a> 标签跳转
  const anchor = target.closest('a');
  if (anchor) {
    const rawHref =
      anchor.getAttribute('href') ||
      anchor.getAttribute('xlink:href') ||
      anchor.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ||
      '';
    if (!rawHref) return;

    const lower = rawHref.trim().toLowerCase();
    if (lower.startsWith('http://') || lower.startsWith('https://')) {
      return; // 外部链接保持默认行为或由浏览器打开
    }

    event.preventDefault();
    event.stopPropagation();
    const resolved = resolveClientSvgHref(props.currentPath, rawHref);
    if (resolved) {
      emit('navigate', resolved, rawHref);
    }
  }
}
</script>

<template>
  <div
    ref="containerRef"
    class="svg-render-container"
    :class="{
      'highlight-hotspots': highlightHotspots,
      'w-full h-full': fitContainer,
      'pointer-events-none': !interactive
    }"
    @click="handleClick"
    v-html="cleanSvg"
  />
</template>
