<script setup lang="ts">
import { ref } from 'vue';
import { Lock, KeyRound, ArrowRight } from 'lucide-vue-next';
import { useAppStore } from '../stores/appStore';

const emit = defineEmits<{
  (e: 'unlocked'): void;
}>();

const appStore = useAppStore();
const inputToken = ref('');
const rememberToken = ref(true);
const submitting = ref(false);
const errorMsg = ref('');

async function handleSubmit() {
  if (!inputToken.value.trim()) {
    errorMsg.value = '请输入访问 Token';
    return;
  }
  errorMsg.value = '';
  submitting.value = true;
  try {
    await appStore.verifyAndLogin(inputToken.value, rememberToken.value);
    appStore.showToast('验证通过，欢迎回到 SVG Studio');
    emit('unlocked');
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Token 验证失败';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="min-h-screen w-screen flex items-center justify-center p-4 stage-dots">
    <div class="w-full max-w-md app-surface border app-border rounded-2xl shadow-xl overflow-hidden">
      <div class="px-6 pt-7 pb-5 border-b app-border flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-[#007AFF] flex items-center justify-center shrink-0 shadow-xs">
          <Lock class="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 class="text-base font-bold app-text">SVG Studio 访问验证</h1>
          <p class="text-xs app-text-sec mt-0.5">当前服务已启用 Token 保护，请输入访问密钥以继续</p>
        </div>
      </div>

      <form class="p-6 space-y-4 text-xs" @submit.prevent="handleSubmit">
        <div>
          <label class="block font-semibold app-text mb-1.5">访问 Token</label>
          <div class="relative">
            <KeyRound class="w-4 h-4 app-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              v-model="inputToken"
              type="password"
              autofocus
              placeholder="输入前端配置或环境变量设置的 Token..."
              class="w-full h-10 pl-9 pr-3 rounded-lg app-subtle border app-border app-text font-mono outline-none focus:border-[#007AFF]"
            />
          </div>
          <p v-if="errorMsg" class="text-[#EF4444] mt-1.5 font-medium">{{ errorMsg }}</p>
        </div>

        <label class="flex items-center gap-2 cursor-pointer select-none app-text-sec">
          <input v-model="rememberToken" type="checkbox" class="accent-[#007AFF] rounded" />
          <span>将 Token 保存在本地浏览器存储 (localStorage)，下次免重复输入</span>
        </label>

        <button
          type="submit"
          :disabled="submitting"
          class="w-full h-10 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <span>{{ submitting ? '验证中...' : '验证并进入工作台' }}</span>
          <ArrowRight class="w-4 h-4" />
        </button>
      </form>
    </div>
  </div>
</template>
