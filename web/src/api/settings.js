import axios from 'axios';

export function fetchSettings() {
  return axios.get('/api/settings');
}

export function saveSettings(payload) {
  return axios.put('/api/settings', payload);
}

export function selectDownloadFolder() {
  return axios.post('/api/settings/select-folder');
}

export function selectExportFolder() {
  return axios.post('/api/settings/select-export-folder');
}

export function exportVideos(payload) {
  return axios.post('/api/settings/export-videos', payload);
}
