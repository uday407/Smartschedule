import axios from 'axios';

export const getApiBaseUrl = () => {
    let url = import.meta.env.VITE_API_URL;
    if (url) {
        url = url.trim();
        if (!url.startsWith('http://') && !url.startsWith('https://')) url = `https://${url}`;
        url = url.endsWith('/') ? url.slice(0, -1) : url;
        if (
            url.includes('smartscheduler-backend.onrender.com') ||
            url.includes('app-backend-94b1.onrender.com') ||
            url.includes('smartscheduler-backend-us41.onrender.com')
        ) {
            return 'https://smartscheduler-plus-api.onrender.com';
        }
        return url;
    }
    if (typeof window !== 'undefined' && window.location?.origin) {
        if (window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1')) {
            return 'http://localhost:8080';
        }
        return 'https://smartscheduler-plus-api.onrender.com';
    }
    return 'http://localhost:8080';
};

export const API_BASE_URL = getApiBaseUrl();

export const getStoredToken = () => {
    try {
        const t = localStorage.getItem('token');
        return (!t || t === 'undefined' || t === 'null') ? null : t;
    } catch {
        localStorage.removeItem('token');
        return null;
    }
};

export const getStoredUser = () => {
    try {
        const u = localStorage.getItem('user');
        return (!u || u === 'undefined' || u === 'null') ? null : JSON.parse(u);
    } catch {
        localStorage.removeItem('user');
        return null;
    }
};

const api = axios.create({
    baseURL: API_BASE_URL,
    timeout: 30000,
});

api.interceptors.request.use(
    (config) => {
        const t = getStoredToken();
        if (t) {
            config.headers['Authorization'] = `Bearer ${t}`;
        }
        return config;
    },
    (err) => Promise.reject(err)
);

api.interceptors.response.use(
    (res) => res,
    async (error) => {
        const original = error.config;
        if (error.response?.status === 401 && !original?._retry) {
            const refreshToken = localStorage.getItem('refreshToken');
            if (refreshToken) {
                original._retry = true;
                try {
                    const r = await axios.post(`${API_BASE_URL}/api/auth/refreshtoken`, { refreshToken });
                    if (r.data?.token) {
                        localStorage.setItem('token', r.data.token);
                        original.headers['Authorization'] = `Bearer ${r.data.token}`;
                        return api(original);
                    }
                } catch {
                    // Refresh failed; caller handles gracefully
                }
            }
        }
        return Promise.reject(error);
    }
);

export function subscribeRealtimeEvents(onEvent, onStatusChange) {
    let es = null;
    let closed = false;
    let retryTimer = null;
    let retryDelay = 2000;

    const connect = () => {
        if (closed) return;
        try {
            onStatusChange?.('CONNECTING');
            es = new EventSource(`${API_BASE_URL}/api/events/stream`);

            es.addEventListener('CONNECTED', () => {
                retryDelay = 2000;
                onStatusChange?.('LIVE');
            });

            const eventNames = [
                'SCHEDULE_CREATED',
                'SCHEDULE_UPDATED',
                'SCHEDULE_STATUS_CHANGED',
                'SCHEDULE_DELETED',
                'AI_GENERATED',
                'ROOM_UPDATED',
                'NOTIFICATION',
            ];

            eventNames.forEach((evtName) => {
                es.addEventListener(evtName, (msg) => {
                    onStatusChange?.('LIVE');
                    try {
                        const data = JSON.parse(msg.data || '{}');
                        onEvent?.(evtName, data);
                    } catch {
                        onEvent?.(evtName, {});
                    }
                });
            });

            es.onerror = () => {
                onStatusChange?.('RECONNECTING');
                es?.close();
                if (!closed) {
                    retryTimer = setTimeout(connect, retryDelay);
                    retryDelay = Math.min(retryDelay * 1.5, 15000);
                }
            };
        } catch {
            onStatusChange?.('OFFLINE');
        }
    };

    connect();

    return () => {
        closed = true;
        clearTimeout(retryTimer);
        es?.close();
    };
}

export default api;
