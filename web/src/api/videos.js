import axios from 'axios';

export function fetchVideos(params = {}) {
  return axios.get('/api/videos', { params });
}

export function syncVideos() {
  return axios.post('/api/videos/sync');
}

export function downloadVideo(id) {
  return axios.post(`/api/videos/${id}/download`);
}

export function pauseVideo(id) {
  return axios.post(`/api/videos/${id}/pause`);
}

export function resumeVideo(id) {
  return axios.post(`/api/videos/${id}/resume`);
}

export function deleteVideo(id) {
  return axios.delete(`/api/videos/${id}`);
}

export function openVideoFolder(id) {
  return axios.post(`/api/videos/${id}/open-folder`);
}

export function downloadAllVideos() {
  return axios.post('/api/videos/download-all');
}

export function stopAllVideos() {
  return axios.post('/api/videos/stop-all');
}

export function pauseAllVideos() {
  return axios.post('/api/videos/pause-all');
}

export function resumeAllVideos() {
  return axios.post('/api/videos/resume-all');
}

export function resetFailedVideos() {
  return axios.post('/api/videos/reset-failed');
}

export function clearVideoHistory() {
  return axios.delete('/api/videos');
}

export function getVideoStreamUrl(id) {
  return `/api/videos/${id}/stream`;
}
