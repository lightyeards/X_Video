<template>
  <div class="video-list-wrap" v-loading="loading">
    <div v-if="pagedItems.length" class="video-list">
      <article
        v-for="row in pagedItems"
        :key="row.id"
        class="video-row"
        :class="[statusClass(row), { 'row-selected': selectedIds.has(row.id) }]"
      >
        <div class="row-check">
          <el-checkbox
            :model-value="selectedIds.has(row.id)"
            @change="(v) => $emit('toggle-select', row.id, v)"
            size="small"
          />
        </div>
        <div class="thumb-wrap">
          <template v-if="row.thumbnail_url">
            <div v-if="!row._imgLoaded && !row._imgError" class="thumb-loading">
              <span class="spinner-sm"></span>
            </div>
            <img
              :data-src="row.thumbnail_url"
              class="thumb lazy-img"
              :class="{ 'thumb-hidden': !row._imgLoaded }"
              alt=""
              @load="row._imgLoaded = true"
              @error="row._imgError = true; row._imgLoaded = false"
            />
            <div v-if="row._imgError" class="thumb-empty">
              <el-icon><Film /></el-icon>
              失败
            </div>
          </template>
          <div v-else class="thumb-empty">
            <el-icon><Film /></el-icon>
            无图
          </div>
          <span class="thumb-badge">
            <el-icon><VideoPlay /></el-icon>
          </span>
        </div>

        <div class="video-main">
          <div class="video-title-row">
            <div>
              <span class="handle">@{{ row.author_handle || 'unknown' }}</span>
            </div>
            <span class="status-pill" :class="statusClass(row)">{{ statusLabel(row.download_status) }}</span>
          </div>

          <div class="video-meta-grid">
            <span>
              <el-icon><DataLine /></el-icon>
              {{ formatBytes(row.file_size) }}
            </span>
            <span>
              <el-icon><Timer /></el-icon>
              {{ formatDate(row.source_created_at || row.created_at) }}
            </span>
            <span>
              <el-icon><Operation /></el-icon>
              ID {{ row.tweet_id || row.id }}
            </span>
          </div>

          <div class="progress-line" :class="{ muted: row.download_status !== 'downloading' }">
            <div class="progress-bar">
              <div class="progress-fill" :style="{ width: progressWidth(row) + '%' }"></div>
            </div>
            <span>{{ progressText(row) }}</span>
          </div>

          <p v-if="row.last_error" class="error-note">{{ row.last_error }}</p>
        </div>

        <div class="row-actions">
          <button
            v-if="row.download_status === 'pending' || row.download_status === 'failed'"
            class="btn btn-sm btn-primary"
            @click="$emit('download-one', row)"
          >
            <el-icon><Download /></el-icon>
            下载
          </button>
          <button
            v-if="row.download_status === 'downloading'"
            class="btn btn-sm btn-warning"
            @click="$emit('pause-one', row)"
          >
            <el-icon><VideoPause /></el-icon>
            暂停
          </button>
          <button
            v-if="row.download_status === 'paused'"
            class="btn btn-sm btn-primary"
            @click="$emit('resume-one', row)"
          >
            <el-icon><VideoPlay /></el-icon>
            继续
          </button>
          <button
            v-if="row.download_status === 'downloading' || row.download_status === 'paused' || row.download_status === 'queued'"
            class="btn btn-sm btn-danger-ghost"
            @click="$emit('stop-one', row)"
          >
            停止
          </button>
          <a v-if="row.tweet_url" :href="row.tweet_url" target="_blank" rel="noreferrer" class="link-btn btn-blue">
            <el-icon><Link /></el-icon>
            原帖
          </a>
          <el-select
            :model-value="row.download_status"
            size="small"
            class="status-select"
            @change="(value) => $emit('update-status', row, value)"
          >
            <el-option label="未下载" value="pending" />
            <el-option label="已暂停" value="paused" />
            <el-option label="已下载" value="downloaded" />
            <el-option label="失败" value="failed" />
          </el-select>
        </div>
      </article>
    </div>

    <div v-else class="empty-state">
      <span class="empty-icon"><el-icon><VideoCamera /></el-icon></span>
      <h3>还没有视频记录</h3>
      <p>同步喜欢的视频后，这里会以媒体卡片行展示每条视频。</p>
    </div>
  </div>

  <div class="pagination-wrap">
    <el-pagination
      :current-page="currentPage"
      :page-size="pageSize"
      :page-sizes="[20, 50, 100, 200]"
      :total="total"
      layout="total, sizes, prev, pager, next"
      background
      @update:current-page="$emit('update:currentPage', $event)"
      @update:page-size="$emit('update:pageSize', $event)"
    />
  </div>
</template>

<script setup>
import {
  DataLine,
  Download,
  Film,
  Link,
  Operation,
  Timer,
  VideoCamera,
  VideoPause,
  VideoPlay
} from '@element-plus/icons-vue';
import {
  formatBytes,
  formatDate,
  progressText,
  progressWidth,
  statusClass,
  statusLabel
} from '../utils/formatters.js';

defineProps({
  loading: { type: Boolean, default: false },
  pagedItems: { type: Array, default: () => [] },
  selectedIds: { type: Object, default: () => new Set() },
  currentPage: { type: Number, default: 1 },
  pageSize: { type: Number, default: 20 },
  total: { type: Number, default: 0 }
});

defineEmits([
  'toggle-select',
  'download-one',
  'pause-one',
  'resume-one',
  'stop-one',
  'update-status',
  'update:currentPage',
  'update:pageSize'
]);
</script>