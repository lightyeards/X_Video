<template>
  <div class="library-toolbar">
    <div class="toolbar-copy">
      <el-checkbox :model-value="selectAllPage" @change="$emit('toggle-select-all', $event)" size="small" />
      <span>媒体列表视图</span>
    </div>
    <div v-if="selectedCount" class="batch-actions">
      <span class="batch-count">已选 {{ selectedCount }} 项</span>
      <button class="btn btn-sm btn-primary" @click="$emit('batch-download')">批量下载</button>
      <button class="btn btn-sm btn-warning" @click="$emit('batch-set-status', 'pending')">重置为未下载</button>
      <button class="btn btn-sm btn-danger-ghost" @click="$emit('batch-clear')">取消选择</button>
    </div>
    <template v-else>
      <div class="toolbar-search">
        <input
          :value="searchHandle"
          type="text"
          class="search-input"
          placeholder="搜索 @用户名"
          @input="$emit('update:searchHandle', $event.target.value)"
        />
      </div>
      <div class="toolbar-filter">
        <button
          v-for="f in statusFilters"
          :key="f.value"
          class="filter-btn"
          :class="{ active: searchStatus === f.value }"
          @click="$emit('update:searchStatus', f.value)"
        >
          {{ f.label }}
        </button>
      </div>
    </template>
    <span class="toolbar-chip">每页 {{ pageSize }} 条</span>
  </div>
</template>

<script setup>
import { STATUS_FILTERS } from '../utils/formatters.js';

defineProps({
  selectAllPage: { type: Boolean, default: false },
  selectedCount: { type: Number, default: 0 },
  searchHandle: { type: String, default: '' },
  searchStatus: { type: String, default: '' },
  statusFilters: { type: Array, default: () => STATUS_FILTERS },
  pageSize: { type: Number, default: 20 }
});

defineEmits([
  'toggle-select-all',
  'batch-download',
  'batch-set-status',
  'batch-clear',
  'update:searchHandle',
  'update:searchStatus'
]);
</script>