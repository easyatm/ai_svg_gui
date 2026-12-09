<script setup lang="ts">
withDefaults(
  defineProps<{
    frameless?: boolean;
  }>(),
  {
    frameless: false
  }
);
</script>

<template>
  <div
    v-if="frameless"
    class="bg-white rounded-lg shadow-[0_8px_30px_rgba(0,0,0,0.08)] border border-[#D8DCE3] overflow-hidden"
  >
    <slot />
  </div>

  <!-- iPhone 16 Pro 钛金属实体外壳 (402×874 逻辑比例，无滚动条) -->
  <div v-else class="relative inline-block select-none px-[4px]">
    <!-- 左侧实体按键：静音/操作按钮 + 音量加 + 音量减 -->
    <div
      class="absolute left-[1px] top-[128px] w-[3px] h-[26px] rounded-l-sm bg-gradient-to-b from-[#D4D0C8] via-[#8E8A82] to-[#B8B4AC] shadow-xs"
    />
    <div
      class="absolute left-[1px] top-[174px] w-[3px] h-[48px] rounded-l-sm bg-gradient-to-b from-[#D4D0C8] via-[#8E8A82] to-[#B8B4AC] shadow-xs"
    />
    <div
      class="absolute left-[1px] top-[234px] w-[3px] h-[48px] rounded-l-sm bg-gradient-to-b from-[#D4D0C8] via-[#8E8A82] to-[#B8B4AC] shadow-xs"
    />

    <!-- 右侧实体按键：电源键 -->
    <div
      class="absolute right-[1px] top-[198px] w-[3px] h-[72px] rounded-r-sm bg-gradient-to-b from-[#D4D0C8] via-[#8E8A82] to-[#B8B4AC] shadow-xs"
    />

    <!-- 钛金属外框 -->
    <div
      class="relative rounded-[54px] p-[3px] shadow-[0_24px_56px_rgba(15,23,42,0.28),0_4px_14px_rgba(0,0,0,0.14)]"
      style="background: linear-gradient(145deg, #D8D4CC 0%, #9E9A92 22%, #7D7971 50%, #B8B4AC 78%, #EAE7E1 100%)"
    >
      <!-- 极窄黑边内框 -->
      <div class="relative rounded-[51px] bg-[#0B0C0E] p-[8px]">
        <!-- 屏幕区域 (宽度固定 390px，高度自适应且隐藏滚动条) -->
        <div
          class="iphone-screen relative w-[390px] min-h-[844px] max-h-[844px] rounded-[43px] bg-white overflow-y-auto overflow-x-hidden"
        >
          <!-- 灵动岛 (Dynamic Island) -->
          <div
            class="sticky top-[10px] z-20 flex justify-center pointer-events-none h-0 overflow-visible"
          >
            <div
              class="w-[104px] h-[28px] rounded-full bg-[#090A0C] shadow-[inset_0_0_2px_rgba(255,255,255,0.12)] flex items-center justify-end pr-[10px]"
            >
              <!-- 前置镜头微反光 -->
              <div
                class="w-[12px] h-[12px] rounded-full flex items-center justify-center"
                style="background: radial-gradient(circle at 38% 38%, #1E2B4A 0%, #0D1322 55%, #05070B 100%)"
              >
                <span class="w-[3px] h-[3px] rounded-full bg-[#4F6DB8]/60 -translate-x-[1px] -translate-y-[1px]" />
              </div>
            </div>
          </div>

          <!-- SVG 渲染内容（强制宽度 100% 贴合屏幕，消除横向溢出与滚动条） -->
          <div class="iphone-svg-slot w-full min-h-[844px]">
            <slot />
          </div>

          <!-- 底部 Home 指示条 -->
          <div
            class="sticky bottom-[7px] z-20 flex justify-center pointer-events-none h-0 overflow-visible"
          >
            <div class="w-[132px] h-[4.5px] -translate-y-[5px] rounded-full bg-black/25 backdrop-blur-xs" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 完全隐藏滚轮/滚动条，同时保留长页面纵向平滑滚动能力 */
.iphone-screen {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.iphone-screen::-webkit-scrollbar {
  display: none;
}

.iphone-svg-slot :deep(svg) {
  width: 100% !important;
  height: auto !important;
  display: block;
}
</style>
