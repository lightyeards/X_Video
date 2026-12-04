<template>
  <template>
  <header class="hero glass-panel">
    <div class="hero-copy">
      <div class="eyebrow-row">
        <span class="badge">X LIKES VIDEO WORKBENCH</span>
        <span class="soft-chip">媒体归档</span>
      </div>

      <h1 class="title">喜欢的视频管理台</h1>
      <p class="subtitle">
        同步<template v-if="targetUser"> @{{ targetUser }} </template>喜欢的视频，在一个清爽的媒体工作台里完成目录绑定、状态修正与批量下载。
      </p>

      <div class="meta-row">
        <span class="meta-pill">
          <el-icon><Collection /></el-icon>
          {{ totalCount }} 条记录
        </span>
        <span class="meta-pill cookie-status" :class="cookieStatusClass">
          <span class="dot"></span>
          {{ cookieStatusLabel }}
          <template v-if="lastCheckTime"> · {{ lastCheckTime }}</template>
          <button class="icon-btn" aria-label="重新检测 Cookie" @click="$emit('check-cookie')">
            <el-icon><RefreshRight /></el-icon>
          </button>
        </span>
        <span class="meta-pill network-status" :class="networkOnline ? 'status-valid' : 'status-expired'">
          <span class="dot"></span>
          {{ networkOnline ? '网络正常' : '网络异常' }}
          <template v-if="networkOnline && networkLatency >= 0"> · {{ networkLatency }}ms</template>
        </span>
        <span class="meta-pill" :title="downloadRoot || '尚未设置下载目录'">
          <el-icon><FolderOpened /></el-icon>
          {{ downloadRoot ? '目录已绑定' : '目录未设置' }}
        </span>
      </div>
    </div>

    <div class="command-deck">
      <div class="deck-meter">
        <span>归档完成度</span>
        <strong>{{ completionRate }}%</strong>
      </div>
      <div class="deck-track">
        <span :style="{ width: completionRate + '%' }"></span>
      </div>
      <div class="hero-actions">
        <button class="btn btn-ghost" @click="$emit('open-auth')">
          <el-icon><Connection /></el-icon>
          登录设置
        </button>
        <button class="btn btn-ghost" @click="$emit('open-settings')">
          <el-icon><Setting /></el-icon>
          配置
        </button>
        <button class="btn btn-primary" :disabled="syncing || !authConfigured" @click="$emit('sync', 'incremental')">
          <span v-if="syncing && syncMode === 'incremental'" class="spinner"></span>
          <el-icon v-else><Refresh /></el-icon>
          增量同步
        </button>
        <button class="btn btn-accent" :disabled="syncing || !authConfigured" @click="$emit('sync', 'full')">
          <span v-if="syncing && syncMode === 'full'" class="spinner"></span>
          <el-icon v-else><Refresh /></el-icon>
          全量同步
        </button>
        <button class="btn btn-accent download-all" :disabled="bulkDownloading" @click="$emit('download-all')">
          <span v-if="bulkDownloading" class="spinner"></span>
          <el-icon v-else><Download /></el-icon>
          全部未下载一键下载
        </button>
        <button class="btn btn-ghost" @click="$emit('stop-all')">
          <el-icon><CircleClose /></el-icon>
          全部停止
        </button>
        <button class="btn btn-ghost" @click="$emit('toggle-pause-all')">
          <span v-if="pauseAllLoading" class="spinner" style="border-top-color:var(--accent)"></span>
          <el-icon v-else-if="canResumeAll"><VideoPlay /></el-icon>
          <el-icon v-else><VideoPause /></el-icon>
          {{ canResumeAll ? '全部恢复' : '全部暂停' }}
        </button>
        <button class="btn btn-ghost" :disabled="!failedCount" @click="$emit('retry-failed')">
          <el-icon><RefreshRight /></el-icon>
          失败重试
        </button>
        <button class="btn btn-danger-ghost" @click="$emit('clear-database')">
          <el-icon><Delete /></el-icon>
          清空数据库
        </button>
      </div>
    </div>
  </header>

  <section class="overview-grid">
    <article class="stat-card tone-blue">
      <div class="stat-top">
        <span class="stat-icon">
          <el-icon><Collection /></el-icon>
        </span>
        <span>视频总量</span>
      </div>
      <div class="stat-value">{{ totalCount }}</div>
      <p class="stat-note">喜欢的媒体资产</p>
    </article>

    <article class="stat-card tone-green">
      <div class="stat-top">
        <span class="stat-icon">
          <el-icon><CircleCheckFilled /></el-icon>
        </span>
        <span>已完成</span>
      </div>
      <div class="stat-value">{{ downloadedCount }}</div>
      <p class="stat-note">{{ completionRate }}% 已归档</p>
    </article>

    <article class="stat-card tone-status status-dashboard">
      <div class="stat-top status-top">
        <span class="stat-icon">
          <el-icon><WarningFilled /></el-icon>
        </span>
        <span>状态分布</span>
      </div>
      <div class="status-summary">
        <div class="status-summary-number">
          <span>处理中</span>
          <strong>{{ workingCount }}</strong>
        </div>
        <div class="status-summary-copy">
          <span class="status-summary-chip">{{ statusCaption }}</span>
          <p>{{ attentionCount }} 条等待归档处理</p>
        </div>
      </div>
      <div class="status-meters">
        <div
          v-for="item in statusOverview"
          :key="item.key"
          class="status-meter"
          :class="`meter-${item.key}`"
        >
          <div class="status-meter-head">
            <span class="status-meter-label">
              <i></i>
              {{ item.label }}
            </span>
            <strong>{{ item.count }}</strong>
          </div>
          <div class="status-meter-track">
            <span :style="{ width: item.width }"></span>
          </div>
        </div>
      </div>
    </article>
  </section>
</template>

<script setup>
import {
  CircleCheckFilled,
  CircleClose,
  Collection,
  Connection,
  Delete,
  Download,
  FolderOpened,
  Refresh,
  RefreshRight,
  Setting,
  VideoPause,
  VideoPlay,
  WarningFilled
} from '@element-plus/icons-vue';

defineProps({
  targetUser: { type: String, default: '' },
  totalCount: { type: Number, default: 0 },
  cookieStatusClass: { type: String, default: '' },
  cookieStatusLabel: { type: String, default: '' },
  lastCheckTime: { type: String, default: '' },
  networkOnline: { type: Boolean, default: true },
  networkLatency: { type: Number, default: -1 },
  downloadRoot: { type: String, default: '' },
  completionRate: { type: Number, default: 0 },
  syncing: { type: Boolean, default: false },
  syncMode: { type: String, default: 'incremental' },
  authConfigured: { type: Boolean, default: false },
  bulkDownloading: { type: Boolean, default: false },
  pauseAllLoading: { type: Boolean, default: false },
  canResumeAll: { type: Boolean, default: false },
  failedCount: { type: Number, default: 0 },
  downloadedCount: { type: Number, default: 0 },
  workingCount: { type: Number, default: 0 },
  statusCaption: { type: String, default: '' },
  attentionCount: { type: Number, default: 0 },
  statusOverview: { type: Array, default: () => [] }
});

defineEmits([
  'check-cookie',
  'open-auth',
  'open-settings',
  'sync',
  'download-all',
  'stop-all',
  'toggle-pause-all',
  'retry-failed',
  'clear-database'
]);
</script>