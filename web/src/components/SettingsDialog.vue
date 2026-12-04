<template>
  <el-dialog
    :model-value="modelValue"
    title="系统配置"
    width="560px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <el-tabs :model-value="settingsTab" @update:model-value="$emit('update:settingsTab', $event)">
      <el-tab-pane label="系统设置" name="system">
        <div class="settings-section">
          <h3 class="settings-title">下载目录</h3>
          <el-input
            :model-value="downloadRoot"
            placeholder="输入或选择下载目录路径"
            clearable
            @update:model-value="$emit('update:downloadRoot', $event)"
          >
            <template #append>
              <el-button @click="$emit('pick-folder')">浏览</el-button>
            </template>
          </el-input>
          <div class="settings-row">
            <span class="settings-hint">视频文件会统一写入这个目录</span>
            <button class="btn btn-sm btn-primary" :disabled="!downloadRoot" @click="$emit('save-folder')">保存目录</button>
          </div>
        </div>

        <el-divider />

        <div class="settings-section">
          <h3 class="settings-title">Cookie 检测</h3>
          <div class="settings-row">
            <span class="settings-label">定时检测间隔</span>
            <el-input-number v-model="settingsForm.cookieCheckInterval" :min="1" :max="60" :step="1" size="small" />
            <span class="settings-unit">分钟</span>
          </div>
          <div class="settings-row">
            <span class="settings-hint">自动检测 Cookie 有效性的时间间隔，修改后立即生效</span>
            <button class="btn btn-sm btn-primary" @click="$emit('save-check-interval')">保存</button>
          </div>
        </div>

        <el-divider />

        <div class="settings-section">
          <h3 class="settings-title">网络检测</h3>
          <div class="settings-row">
            <span class="settings-label">检测地址</span>
            <el-input v-model="settingsForm.networkCheckUrl" placeholder="https://www.google.com/generate_204" size="small" style="flex:1" />
          </div>
          <div class="settings-row">
            <span class="settings-label">检测间隔</span>
            <el-input-number v-model="settingsForm.networkCheckInterval" :min="5" :max="300" :step="5" size="small" />
            <span class="settings-unit">秒</span>
          </div>
          <div class="settings-row">
            <span class="settings-hint">HEAD 请求检测连通性，失败后 ping 兜底，断网自动暂停下载</span>
            <button class="btn btn-sm btn-primary" @click="$emit('save-network-check-config')">保存</button>
          </div>
        </div>
      </el-tab-pane>

      <el-tab-pane label="下载设置" name="download">
        <div class="settings-section">
          <h3 class="settings-title">下载配置</h3>
          <div class="settings-row">
            <span class="settings-label">最高限速</span>
            <el-input-number v-model="settingsForm.maxDownloadSpeed" :min="0" :max="102400" :step="256" size="small" />
            <span class="settings-unit">KB/s (0 = 不限速)</span>
          </div>
          <div class="settings-row">
            <span class="settings-label">任务最低速度</span>
            <el-input-number v-model="settingsForm.minDownloadSpeed" :min="0" :max="102400" :step="64" size="small" />
            <span class="settings-unit">KB/s (0 = 不检测)</span>
          </div>
          <div class="settings-row">
            <span class="settings-label">同时下载数</span>
            <el-input-number v-model="settingsForm.maxConcurrentDownloads" :min="1" :max="10" :step="1" size="small" />
            <span class="settings-unit">个任务</span>
          </div>
          <div class="settings-row">
            <span class="settings-hint">最低速度按 30 秒平均值检测，低速任务会自动让位后再优先恢复</span>
            <button class="btn btn-sm btn-primary" @click="$emit('save-download-config')">保存</button>
          </div>
        </div>

        <el-divider />

        <div class="settings-section">
          <h3 class="settings-title">分片下载</h3>
          <div class="settings-row">
            <span class="settings-label">分片策略</span>
            <el-radio-group v-model="settingsForm.chunkMode" size="small">
              <el-radio-button value="fixed">固定分片</el-radio-button>
              <el-radio-button value="smart">智能分片</el-radio-button>
            </el-radio-group>
          </div>
          <div v-if="settingsForm.chunkMode === 'fixed'" class="settings-row">
            <span class="settings-label">分片数量</span>
            <el-input-number v-model="settingsForm.chunkFixedCount" :min="1" :max="32" :step="1" size="small" />
            <span class="settings-unit">段（固定值，所有文件统一）</span>
          </div>
          <template v-else>
            <div v-for="(rule, idx) in settingsForm.chunkSmartRules" :key="idx" class="settings-row">
              <span class="settings-label">&ge; {{ rule.sizeMB }} MB</span>
              <el-input-number v-model="rule.chunks" :min="1" :max="32" :step="1" size="small" />
              <span class="settings-unit">段</span>
            </div>
            <div class="settings-row">
              <span class="settings-hint">按文件大小自动选择分片数，新下载立即生效</span>
            </div>
          </template>
          <div class="settings-row">
            <span class="settings-hint">仅对 &gt; 5MB 的文件启用分片，且服务器支持 Range 时生效</span>
            <button class="btn btn-sm btn-primary" @click="$emit('save-chunk-config')">保存</button>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
  </el-dialog>
</template>

<script setup>
defineProps({
  modelValue: { type: Boolean, default: false },
  settingsTab: { type: String, default: 'system' },
  downloadRoot: { type: String, default: '' },
  settingsForm: {
    type: Object,
    required: true
  }
});

defineEmits([
  'update:modelValue',
  'update:settingsTab',
  'update:downloadRoot',
  'pick-folder',
  'save-folder',
  'save-check-interval',
  'save-network-check-config',
  'save-download-config',
  'save-chunk-config'
]);
</script>