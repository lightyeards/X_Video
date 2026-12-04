<template>
  <el-dialog
    :model-value="modelValue"
    :title="syncMode === 'full' ? '全量同步中...' : '增量同步中...'"
    width="420px"
    :close-on-click-modal="false"
    :show-close="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="sync-content">
      <div class="sync-spinner"><el-icon :size="28"><Loading /></el-icon></div>
      <p class="sync-text">{{ syncMode === 'full' ? '全量获取所有喜欢的视频' : '获取新喜欢的视频' }}</p>
      <div class="sync-stats">
        <span>新增 <strong>{{ syncProgress.count }}</strong> 条</span>
        <span>重复 <strong>{{ syncProgress.duplicates }}</strong> 条</span>
        <span>第 <strong>{{ syncProgress.page }}</strong> 页</span>
      </div>
      <button class="btn btn-danger-ghost" style="margin-top: 16px; width: 100%;" @click="$emit('stop-sync')">停止同步</button>
    </div>
  </el-dialog>
</template>

<script setup>
import { Loading } from '@element-plus/icons-vue';

defineProps({
  modelValue: { type: Boolean, default: false },
  syncMode: { type: String, default: 'incremental' },
  syncProgress: {
    type: Object,
    default: () => ({ count: 0, duplicates: 0, page: 0 })
  }
});

defineEmits(['update:modelValue', 'stop-sync']);
</script>