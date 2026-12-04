<template>
  <el-dialog
    :model-value="modelValue"
    title="X 登录设置"
    width="500px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="auth-section">
      <p class="auth-tip">
        需要提供 X 的 Cookie 才能同步喜欢的视频。从浏览器复制 Cookie 粘贴到下方，自动解析保存。
      </p>
      <div class="auth-status" v-if="authState.configured">
        <span class="tag tag-success">已配置 Cookie ({{ authState.savedAt }}) </span>
        <button class="btn btn-sm btn-danger-ghost" @click="$emit('clear-auth')">清除</button>
      </div>
      <div class="auth-status" v-else>
        <span class="tag tag-warning">未配置 Cookie</span>
      </div>
      <el-form label-position="top" @submit.prevent="$emit('save-cookie')">
        <el-form-item label="粘贴 Cookie">
          <el-input
            :model-value="cookieText"
            type="textarea"
            :rows="5"
            placeholder="从浏览器 DevTools → Network → 任意 x.com 请求 → Headers → 复制请求头（含 cookie、referer）粘贴到此处"
            @update:model-value="$emit('update:cookieText', $event)"
          />
        </el-form-item>
        <el-form-item>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="!cookieText.trim()"
            @click="$emit('save-cookie')"
          >
            解析并保存
          </button>
        </el-form-item>
      </el-form>
      <el-collapse>
        <el-collapse-item title="如何获取请求头？" name="guide">
          <ol class="guide-list">
            <li>在 Edge 浏览器中打开 <a href="https://x.com" target="_blank">x.com</a> 并登录</li>
            <li>按 <kbd>F12</kbd> 打开开发者工具，切换到 <strong>Network</strong> 标签页</li>
            <li>刷新页面，点击任意一个 <strong>x.com</strong> 的请求</li>
            <li>在 <strong>Headers</strong> 标签下找到 <strong>Request Headers</strong> 区域</li>
            <li>选中 <code>cookie</code>、<code>origin</code>、<code>referer</code> 三行，右键复制粘贴到上方</li>
          </ol>
        </el-collapse-item>
      </el-collapse>
    </div>
  </el-dialog>
</template>

<script setup>
defineProps({
  modelValue: { type: Boolean, default: false },
  authState: {
    type: Object,
    default: () => ({ configured: false, savedAt: '' })
  },
  cookieText: { type: String, default: '' }
});

defineEmits(['update:modelValue', 'update:cookieText', 'save-cookie', 'clear-auth']);
</script>