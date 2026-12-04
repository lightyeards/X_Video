import { ref, onUnmounted } from 'vue';

export function useVideoEvents({
  url = '/api/download-progress',
  onProgress,
  onStatus,
  onError,
} = {}) {
  const eventSource = ref(null);
  const connected = ref(false);
  let reconnectTimer = null;

  function disconnect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (eventSource.value) {
      eventSource.value.close();
      eventSource.value = null;
    }
    connected.value = false;
  }

  function connect() {
    disconnect();

    const source = new EventSource(url);
    eventSource.value = source;

    source.onopen = () => {
      connected.value = true;
    };

    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'progress') {
          onProgress?.(data);
        } else if (data.type === 'status') {
          onStatus?.(data);
        }
      } catch (err) {
        onError?.(err);
      }
    };

    source.onerror = (err) => {
      connected.value = false;
      source.close();
      if (eventSource.value === source) {
        eventSource.value = null;
      }
      onError?.(err);
      reconnectTimer = setTimeout(() => {
        connect();
      }, 3000);
    };
  }

  onUnmounted(() => {
    disconnect();
  });

  return {
    eventSource,
    connected,
    connect,
    disconnect,
  };
}
