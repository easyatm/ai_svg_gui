import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../api/client';
import type { McpLogRecord } from '../types';

export const useMcpLogStore = defineStore('mcpLog', () => {
  const logs = ref<McpLogRecord[]>([]);
  const recentLogs = ref<McpLogRecord[]>([]);
  const total = ref(0);
  const page = ref(1);
  const pageSize = ref(15);
  const loading = ref(false);

  const filterProjectId = ref('');
  const filterToolName = ref('');
  const filterStatus = ref('');
  const filterAuthMode = ref('');
  const searchQuery = ref('');

  const selectedLogId = ref<number | null>(null);

  async function fetchLogs() {
    loading.value = true;
    try {
      const res = await api.listMcpLogs({
        project_id: filterProjectId.value,
        tool_name: filterToolName.value,
        status: filterStatus.value,
        auth_mode: filterAuthMode.value,
        q: searchQuery.value,
        page: page.value,
        pageSize: pageSize.value
      });
      logs.value = res.items;
      total.value = res.total;
      if (res.items.length > 0 && !res.items.some((i) => i.id === selectedLogId.value)) {
        selectedLogId.value = res.items[0].id;
      }
    } finally {
      loading.value = false;
    }
  }

  async function fetchRecentLogs() {
    try {
      const res = await api.listMcpLogs({ page: 1, pageSize: 6 });
      recentLogs.value = res.items;
    } catch {
      recentLogs.value = [];
    }
  }

  function prependRealtimeLog(log: McpLogRecord) {
    recentLogs.value = [log, ...recentLogs.value.filter((x) => x.id !== log.id)].slice(0, 6);

    const matchesFilter =
      (!filterProjectId.value || log.project_id === filterProjectId.value) &&
      (!filterToolName.value || log.tool_name === filterToolName.value) &&
      (!filterStatus.value || log.status === filterStatus.value) &&
      (!filterAuthMode.value || log.auth_mode === filterAuthMode.value);

    if (page.value === 1 && matchesFilter) {
      logs.value = [log, ...logs.value.filter((x) => x.id !== log.id)].slice(0, pageSize.value);
      total.value += 1;
      if (!selectedLogId.value) selectedLogId.value = log.id;
    }
  }

  function resetFilters() {
    filterProjectId.value = '';
    filterToolName.value = '';
    filterStatus.value = '';
    filterAuthMode.value = '';
    searchQuery.value = '';
    page.value = 1;
    fetchLogs();
  }

  return {
    logs,
    recentLogs,
    total,
    page,
    pageSize,
    loading,
    filterProjectId,
    filterToolName,
    filterStatus,
    filterAuthMode,
    searchQuery,
    selectedLogId,
    fetchLogs,
    fetchRecentLogs,
    prependRealtimeLog,
    resetFilters
  };
});
