<template>
  <div class="page-shell">
    <div class="page-content">
      <HeroHeader
        :target-user="targetUser"
        :total-count="totalCount"
        :cookie-status-class="cookieStatusClass"
        :cookie-status-label="cookieStatusLabel"
        :last-check-time="lastCheckTime"
        :network-online="networkOnline"
        :network-latency="networkLatency"
        :download-root="downloadRoot"
        :completion-rate="completionRate"
        :syncing="syncing"
        :sync-mode="syncMode"
        :auth-configured="authState.configured"
        :bulk-downloading="bulkDownloading"
        :pause-all-loading="pauseAllLoading"
        :can-resume-all="canResumeAll"
        :failed-count="failedCount"
        :downloaded-count="downloadedCount"
        :working-count="workingCount"
        :status-caption="statusCaption"
        :attention-count="attentionCount"
        :status-overview="statusOverview"
        @check-cookie="checkCookieStatus(false)"
        @open-auth="openAuthModal"
        @open-settings="openSettingsModal"
        @sync="syncVideos"
        @download-all="downloadAll"
        @stop-all="stopAll"
        @toggle-pause-all="togglePauseAll"
        @retry-failed="retryFailed"
        @clear-database="clearDatabase"
      />

      <VideoToolbar
        :select-all-page="selectAllPage"
        :selected-count="selectedCount"
        v-model:search-handle="searchHandle"
        v-model:search-status="searchStatus"
        :status-filters="STATUS_FILTERS"
        :page-size="pageSize"
        @toggle-select-all="toggleSelectAllPage"
        @batch-download="batchDownload"
        @batch-set-status="batchSetStatus"
        @batch-clear="batchClear"
      />

      <VideoList
        :loading="loading"
        :paged-items="pagedItems"
        :selected-ids="selectedIds"
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :total="filteredItems.length"
        @toggle-select="toggleSelect"
        @download-one="downloadOne"
        @pause-one="pauseOne"
        @resume-one="resumeOne"
        @stop-one="stopOne"
        @update-status="updateVideoStatus"
      />

      <AuthDialog
        v-model="authModalVisible"
        :auth-state="authState"
        v-model:cookie-text="cookieText"
        @save-cookie="parseAndSaveCookie"
        @clear-auth="clearAuth"
      />

      <SyncProgressDialog
        v-model="syncDialogVisible"
        :sync-mode="syncMode"
        :sync-progress="syncProgress"
        @stop-sync="stopSync"
      />

      <SettingsDialog
        v-model="settingsVisible"
        v-model:settings-tab="settingsTab"
        v-model:download-root="downloadRoot"
        :settings-form="settingsForm"
        @pick-folder="pickFolder"
        @save-folder="saveFolder"
        @save-check-interval="saveCheckInterval"
        @save-network-check-config="saveNetworkCheckConfig"
        @save-download-config="saveDownloadConfig"
        @save-chunk-config="saveChunkConfig"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import axios from 'axios';
import { ElMessage, ElMessageBox } from 'element-plus';

import HeroHeader from './components/HeroHeader.vue';
import VideoToolbar from './components/VideoToolbar.vue';
import VideoList from './components/VideoList.vue';
import AuthDialog from './components/AuthDialog.vue';
import SyncProgressDialog from './components/SyncProgressDialog.vue';
import SettingsDialog from './components/SettingsDialog.vue';

import { STATUS_FILTERS, formatBytes } from './utils/formatters';
import {
  fetchVideos as apiFetchVideos,
  downloadVideo as apiDownloadVideo,
  pauseVideo as apiPauseVideo,
  resumeVideo as apiResumeVideo,
  downloadAllVideos as apiDownloadAllVideos,
  stopAllVideos as apiStopAllVideos,
  pauseAllVideos as apiPauseAllVideos,
  resumeAllVideos as apiResumeAllVideos,
  resetFailedVideos as apiResetFailedVideos,
  clearVideoHistory as apiClearVideoHistory,
} from './api/videos';
import {
  fetchAuthStatus as apiFetchAuthStatus,
  checkCookieStatus as apiCheckCookieStatus,
  saveAuthConfig as apiSaveAuthConfig,
} from './api/auth';
import {
  fetchSettings as apiFetchSettings,
  selectDownloadFolder as apiSelectDownloadFolder,
} from './api/settings';
import { useVideoEvents } from './composables/useVideoEvents';

const items = ref([]);
const targetUser = ref('');
const downloadRoot = ref('');
const loading = ref(false);
const syncing = ref(false);
const syncMode = ref('incremental');
const bulkDownloading = ref(false);
const pauseAllLoading = ref(false);

const searchHandle = ref('');
const searchStatus = ref('all');
const currentPage = ref(1);
const pageSize = ref(20);
const selectedIds = ref(new Set());

const authModalVisible = ref(false);
const cookieText = ref('');
const authState = reactive({
  configured: false,
  valid: null,
  username: '',
  message: '',
});
const lastCheckTime = ref('');
const networkOnline = ref(true);
const networkLatency = ref(null);

const syncDialogVisible = ref(false);
const syncProgress = reactive({
  count: 0,
  duplicates: 0,
  page: 0,
});

const settingsVisible = ref(false);
const settingsTab = ref('system');
const settingsForm = reactive({
  cookieCheckInterval: 30,
  networkCheckUrl: 'https://x.com',
  networkCheckInterval: 60,
  maxConcurrent: 3,
  chunkMode: 'smart',
  chunkFixedCount: 4,
  chunkSmartRules: '',
});

let eventSource = null;
let cookieCheckTimer = null;
let networkCheckTimer = null;
let hydrateResolve = null;

const { connect: connectVideoEvents, disconnect: disconnectVideoEvents } = useVideoEvents({
  url: '/api/events',
  onProgress: (payload) => {
    const item = items.value.find((v) => v.id === payload.id);
    if (item) {
      item.progress = payload.progress;
      item.speed = payload.speed;
      if (payload.status) item.status = payload.status;
    }
  },
  onStatus: (payload) => {
    const item = items.value.find((v) => v.id === payload.id);
    if (item && payload.status) item.status = payload.status;
  },
});

const totalCount = computed(() => items.value.length);
const downloadedCount = computed(() => items.value.filter((i) => i.status === 'downloaded').length);
const failedCount = computed(() => items.value.filter((i) => i.status === 'failed').length);
const workingCount = computed(() =>
  items.value.filter((i) => ['downloading', 'queued'].includes(i.status)).length
);
const attentionCount = computed(
  () => failedCount.value + items.value.filter((i) => i.status === 'paused').length
);
const completionRate = computed(() =>
  totalCount.value ? Math.round((downloadedCount.value / totalCount.value) * 100) : 0
);
const canResumeAll = computed(() => items.value.some((i) => i.status === 'paused'));
const statusCaption = computed(() =>
  workingCount.value > 0 ? `正在处理 ${workingCount.value} 个任务` : '所有任务空闲'
);

const cookieStatusClass = computed(() => {
  if (!authState.configured) return 'status-unknown';
  if (authState.valid === true) return 'status-ok';
  if (authState.valid === false) return 'status-error';
  return 'status-unknown';
});

const cookieStatusLabel = computed(() => {
  if (!authState.configured) return '未配置';
  if (authState.valid === true) return 'Cookie 有效';
  if (authState.valid === false) return 'Cookie 已失效';
  return '待检测';
});

const statusOverview = computed(() =>
  STATUS_FILTERS.filter((f) => f.value !== 'all').map((f) => ({
    key: f.value,
    label: f.label,
    count: items.value.filter((i) => i.status === f.value).length,
  }))
);

const filteredItems = computed(() => {
  const kw = searchHandle.value.trim().toLowerCase();
  return items.value.filter((item) => {
    if (searchStatus.value !== 'all' && item.status !== searchStatus.value) return false;
    if (!kw) return true;
    return [item.authorHandle, item.authorName, item.title, item.id]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(kw));
  });
});

const pagedItems = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredItems.value.slice(start, start + pageSize.value);
});

const selectedCount = computed(() => selectedIds.value.size);
const selectAllPage = computed(
  () => pagedItems.value.length > 0 && pagedItems.value.every((i) => selectedIds.value.has(i.id))
);

watch([searchHandle, searchStatus, pageSize], () => {
  currentPage.value = 1;
});

async function loadVideos() {
  loading.value = true;
  try {
    const data = await apiFetchVideos();
    items.value = data.items || [];
    targetUser.value = data.targetUser || '';
    downloadRoot.value = data.downloadRoot || '';
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  } finally {
    loading.value = false;
  }
}

function connectSSE() {
  if (eventSource) eventSource.close();
  eventSource = new EventSource('/api/events');

  eventSource.addEventListener('sync-progress', (e) => {
    const data = JSON.parse(e.data);
    syncProgress.count = data.count || 0;
    syncProgress.duplicates = data.duplicates || 0;
    syncProgress.page = data.page || 0;
  });

  eventSource.addEventListener('sync-complete', async (e) => {
    const data = JSON.parse(e.data);
    syncing.value = false;
    syncDialogVisible.value = false;
    ElMessage.success(`同步完成，新增 ${data.added || 0} 条记录`);
    await loadVideos();
  });

  eventSource.addEventListener('sync-error', (e) => {
    const data = JSON.parse(e.data);
    syncing.value = false;
    syncDialogVisible.value = false;
    ElMessage.error(data.message || '同步失败');
  });

  eventSource.addEventListener('download-progress', (e) => {
    const data = JSON.parse(e.data);
    const item = items.value.find((v) => v.id === data.id);
    if (item) {
      item.status = 'downloading';
      item.progress = data.progress;
      item.downloadedBytes = data.downloadedBytes;
      item.totalBytes = data.totalBytes;
      item.speed = data.speed;
    }
  });

  eventSource.addEventListener('download-complete', (e) => {
    const data = JSON.parse(e.data);
    const item = items.value.find((v) => v.id === data.id);
    if (item) {
      item.status = 'downloaded';
      item.progress = 100;
      item.speed = 0;
    }
  });

  eventSource.addEventListener('download-error', (e) => {
    const data = JSON.parse(e.data);
    const item = items.value.find((v) => v.id === data.id);
    if (item) {
      item.status = 'failed';
      item.error = data.message;
      item.speed = 0;
    }
  });

  eventSource.addEventListener('download-paused', (e) => {
    const data = JSON.parse(e.data);
    const item = items.value.find((v) => v.id === data.id);
    if (item) {
      item.status = 'paused';
      item.speed = 0;
    }
  });

  eventSource.addEventListener('download-stopped', (e) => {
    const data = JSON.parse(e.data);
    const item = items.value.find((v) => v.id === data.id);
    if (item) {
      item.status = 'pending';
      item.progress = 0;
      item.speed = 0;
    }
  });

  eventSource.addEventListener('sizes-hydrated', () => {
    if (hydrateResolve) {
      hydrateResolve();
      hydrateResolve = null;
    }
  });
}

function toggleSelect(id) {
  const next = new Set(selectedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selectedIds.value = next;
}

function toggleSelectAllPage() {
  const next = new Set(selectedIds.value);
  if (selectAllPage.value) {
    pagedItems.value.forEach((i) => next.delete(i.id));
  } else {
    pagedItems.value.forEach((i) => next.add(i.id));
  }
  selectedIds.value = next;
}

async function syncVideos(mode = 'incremental') {
  syncMode.value = mode;
  syncing.value = true;
  syncDialogVisible.value = true;
  syncProgress.count = 0;
  syncProgress.duplicates = 0;
  syncProgress.page = 0;
  try {
    await axios.post('/api/videos/sync', { mode });
  } catch (error) {
    syncing.value = false;
    syncDialogVisible.value = false;
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function stopSync() {
  try {
    await axios.post('/api/videos/sync/stop');
    syncing.value = false;
    syncDialogVisible.value = false;
    ElMessage.info('已请求停止同步');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function downloadOne(row) {
  try {
    await apiDownloadVideo(row.id);
    row.status = 'queued';
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function pauseOne(row) {
  try {
    await apiPauseVideo(row.id);
    row.status = 'paused';
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function resumeOne(row) {
  try {
    await apiResumeVideo(row.id);
    row.status = 'queued';
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function stopOne(row) {
  try {
    await axios.post(`/api/videos/${row.id}/stop`);
    row.status = 'pending';
    row.progress = 0;
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function updateVideoStatus(row, status) {
  try {
    await axios.post(`/api/videos/${row.id}/status`, { status });
    row.status = status;
    ElMessage.success('状态已更新');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function downloadAll() {
  bulkDownloading.value = true;
  try {
    const { data: estimate } = await axios.get('/api/videos/download-estimate');
    if (estimate.unknownCount > 0) {
      await new Promise((resolve) => {
        hydrateResolve = resolve;
        axios.post('/api/videos/hydrate-sizes').catch(() => resolve());
        setTimeout(resolve, 4000);
      });
    }
    const { data: latest } = await axios.get('/api/videos/download-estimate');
    await ElMessageBox.confirm(
      `预计下载 ${latest.pendingCount} 个视频，总大小约 ${formatBytes(latest.totalBytes)}，是否继续？`,
      '批量下载确认',
      { type: 'info' }
    );
    await apiDownloadAllVideos();
    ElMessage.success('已开始全部下载');
    await loadVideos();
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error(error.response?.data?.message || error.message);
    }
  } finally {
    bulkDownloading.value = false;
  }
}

async function stopAll() {
  try {
    await apiStopAllVideos();
    ElMessage.success('已停止全部下载');
    await loadVideos();
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function togglePauseAll() {
  pauseAllLoading.value = true;
  try {
    if (canResumeAll.value) {
      await apiResumeAllVideos();
      ElMessage.success('已恢复全部暂停任务');
    } else {
      await apiPauseAllVideos();
      ElMessage.success('已暂停全部任务');
    }
    await loadVideos();
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  } finally {
    pauseAllLoading.value = false;
  }
}

async function retryFailed() {
  try {
    await apiResetFailedVideos();
    ElMessage.success('已重新排队失败任务');
    await loadVideos();
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function batchDownload() {
  const ids = Array.from(selectedIds.value);
  if (!ids.length) return;
  try {
    await axios.post('/api/videos/batch-download', { ids });
    ElMessage.success(`已加入 ${ids.length} 个下载任务`);
    await loadVideos();
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function batchSetStatus(status) {
  const ids = Array.from(selectedIds.value);
  if (!ids.length) return;
  try {
    await axios.post('/api/videos/batch-status', { ids, status });
    ElMessage.success('批量状态已更新');
    selectedIds.value = new Set();
    await loadVideos();
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function batchClear() {
  const ids = Array.from(selectedIds.value);
  if (!ids.length) return;
  try {
    await ElMessageBox.confirm(`确认删除选中的 ${ids.length} 条记录？`, '批量删除', {
      type: 'warning',
    });
    await axios.post('/api/videos/batch-clear', { ids });
    selectedIds.value = new Set();
    ElMessage.success('已删除选中记录');
    await loadVideos();
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error(error.response?.data?.message || error.message);
    }
  }
}

async function clearDatabase() {
  try {
    await ElMessageBox.confirm('确认清空全部视频记录？此操作不可恢复。', '清空数据库', {
      type: 'warning',
    });
    await apiClearVideoHistory();
    selectedIds.value = new Set();
    ElMessage.success('数据库已清空');
    await loadVideos();
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error(error.response?.data?.message || error.message);
    }
  }
}

function openAuthModal() {
  authModalVisible.value = true;
}

async function checkAuthStatus() {
  try {
    const data = await apiFetchAuthStatus();
    Object.assign(authState, data);
  } catch {
    // ignore
  }
}

async function checkCookieStatus(silent = false) {
  try {
    const data = await apiCheckCookieApi();
    Object.assign(authState, data);
    lastCheckTime.value = new Date().toLocaleTimeString();
    if (!silent) {
      ElMessage[data.valid ? 'success' : 'warning'](
        data.valid ? 'Cookie 验证有效' : data.message || 'Cookie 已失效'
      );
    }
  } catch (error) {
    if (!silent) ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function parseAndSaveCookie() {
  if (!cookieText.value.trim()) {
    ElMessage.warning('请先粘贴 Cookie 内容');
    return;
  }
  try {
    const data = await apiSaveAuthConfig({ cookieText: cookieText.value });
    Object.assign(authState, data);
    authModalVisible.value = false;
    cookieText.value = '';
    ElMessage.success('Cookie 已保存');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function clearAuth() {
  try {
    await axios.post('/api/auth/clear');
    authState.configured = false;
    authState.valid = null;
    authState.username = '';
    ElMessage.success('认证信息已清除');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function openSettingsModal() {
  settingsVisible.value = true;
  try {
    const data = await apiFetchSettings();
    Object.assign(settingsForm, data);
    if (data.downloadRoot) downloadRoot.value = data.downloadRoot;
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function pickFolder() {
  try {
    const data = await apiSelectDownloadFolder();
    if (data?.path) downloadRoot.value = data.path;
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function saveFolder() {
  try {
    await axios.post('/api/settings/folder', { downloadRoot: downloadRoot.value });
    ElMessage.success('下载目录已保存');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function saveCheckInterval() {
  try {
    await axios.post('/api/settings/check-interval', {
      interval: settingsForm.cookieCheckInterval,
    });
    restartCookieTimer();
    ElMessage.success('检测间隔已保存');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function saveDownloadConfig() {
  try {
    await axios.post('/api/settings/download-config', {
      maxConcurrent: settingsForm.maxConcurrent,
    });
    ElMessage.success('下载并发配置已保存');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function saveChunkConfig() {
  try {
    const { data } = await axios.post('/api/settings/chunk-config', {
      chunkMode: settingsForm.chunkMode,
      chunkFixedCount: settingsForm.chunkFixedCount,
      chunkSmartRules: settingsForm.chunkSmartRules,
    });
    settingsForm.chunkMode = data.chunkMode;
    settingsForm.chunkFixedCount = data.chunkFixedCount;
    settingsForm.chunkSmartRules = data.chunkSmartRules;
    ElMessage.success('分片配置已保存');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

async function saveNetworkCheckConfig() {
  try {
    const { data } = await axios.post('/api/settings/network-check', {
      url: settingsForm.networkCheckUrl,
      interval: settingsForm.networkCheckInterval,
    });
    settingsForm.networkCheckUrl = data.networkCheckUrl;
    settingsForm.networkCheckInterval = data.networkCheckInterval;
    startNetworkCheck();
    ElMessage.success('网络检测配置已保存');
  } catch (error) {
    ElMessage.error(error.response?.data?.message || error.message);
  }
}

function restartCookieTimer() {
  if (cookieCheckTimer) clearInterval(cookieCheckTimer);
  const mins = Number(settingsForm.cookieCheckInterval) || 30;
  cookieCheckTimer = setInterval(() => checkCookieStatus(true), mins * 60 * 1000);
}

async function checkNetwork() {
  const start = performance.now();
  try {
    await fetch(settingsForm.networkCheckUrl || 'https://x.com', {
      mode: 'no-cors',
      cache: 'no-store',
    });
    networkOnline.value = true;
    networkLatency.value = Math.round(performance.now() - start);
  } catch {
    networkOnline.value = false;
    networkLatency.value = null;
  }
}

function startNetworkCheck() {
  if (networkCheckTimer) clearInterval(networkCheckTimer);
  checkNetwork();
  const secs = Number(settingsForm.networkCheckInterval) || 60;
  networkCheckTimer = setInterval(checkNetwork, secs * 1000);
}

onMounted(() => {
  loadVideos();
  checkAuthStatus();
  connectSSE();
  connectVideoEvents();
  restartCookieTimer();
  startNetworkCheck();
});

onUnmounted(() => {
  if (eventSource) eventSource.close();
  disconnectVideoEvents();
  if (cookieCheckTimer) clearInterval(cookieCheckTimer);
  if (networkCheckTimer) clearInterval(networkCheckTimer);
});
</script>
