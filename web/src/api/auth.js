import axios from 'axios';

export function fetchAuthStatus() {
  return axios.get('/api/auth/status');
}

export function checkCookieStatus() {
  return axios.post('/api/auth/check-cookie');
}

export function openXLogin() {
  return axios.post('/api/auth/login');
}

export function saveAuthConfig(payload) {
  return axios.put('/api/auth/config', payload);
}
