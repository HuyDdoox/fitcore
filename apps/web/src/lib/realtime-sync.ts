'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  API_BASE_URL,
  getAccessToken,
  invalidateClientApiCache,
  registerClientMutationListener,
} from './api';
import { toast } from './toast';

export const REALTIME_EVENT_NAME = 'fitcore:realtime';
const BROADCAST_CHANNEL_NAME = 'fitcore-realtime-v1';

const SCOPE_QUERY_KEYS: Record<string, string[][]> = {
  home: [['public-trainers'], ['public-branches']],
  banners: [],
  plans: [['pt-pack-plans']],
  branches: [['branches'], ['public-branches']],
  community: [['community-posts'], ['community-reviews'], ['community-trainers-options']],
  posts: [['community-posts']],
  reviews: [['community-reviews'], ['public-trainers'], ['trainers']],
  vouchers: [['public-vouchers-catalog'], ['member-vouchers-wallet'], ['admin-vouchers']],
  classes: [['class-sessions'], ['class-my-bookings'], ['trainer-sessions']],
  checkins: [['trainer-clients']],
  payments: [['member-pt-quota'], ['trainer-own-commission']],
  trainers: [['public-trainers'], ['trainers'], ['community-trainers-options']],
  trainer: [['trainer-overview'], ['trainer-pt-bookings'], ['trainer-sessions'], ['trainer-clients']],
  staff: [['public-trainers'], ['trainers']],
  members: [['admin-voucher-members'], ['trainer-clients']],
  overview: [['trainer-overview'], ['member-pt-quota'], ['class-my-bookings']],
  profile: [],
  'pt-bookings': [['member-pt-bookings'], ['member-pt-quota'], ['trainer-pt-bookings'], ['trainer-overview']],
  notifications: [['user-notifications']],
  reports: [['trainer-own-commission']],
  auth: [['user-notifications']],
};

export function mapScopesToQueryKeys(scopes: readonly string[]): string[][] {
  const seen = new Set<string>();
  const keys: string[][] = [];
  for (const scope of scopes) {
    const mapped = SCOPE_QUERY_KEYS[scope];
    if (!mapped) continue;
    for (const key of mapped) {
      const id = key.join(':');
      if (!seen.has(id)) {
        seen.add(id);
        keys.push(key);
      }
    }
  }
  return keys;
}

export function resolveClientScopesFromUrl(rawUrl?: string): string[] {
  const path = (rawUrl ?? '').split('?')[0].toLowerCase();
  if (path.includes('/banners')) return ['home', 'banners'];
  if (path.includes('/plans')) return ['home', 'plans'];
  if (path.includes('/branches')) return ['home', 'branches'];
  if (path.includes('/posts')) return ['community', 'posts'];
  if (path.includes('/reviews')) return ['home', 'community', 'reviews', 'trainers'];
  if (path.includes('/vouchers')) return ['vouchers', 'overview'];
  if (path.includes('/classes')) return ['home', 'classes', 'overview', 'trainer'];
  if (path.includes('/checkins')) return ['checkins', 'overview', 'profile', 'reports'];
  if (path.includes('/payments')) return ['payments', 'overview', 'profile', 'reports', 'notifications'];
  if (path.includes('/trainer') || path.includes('/staff')) {
    return ['home', 'trainers', 'trainer', 'staff', 'overview', 'pt-bookings'];
  }
  if (path.includes('/portal')) {
    return ['overview', 'profile', 'trainers', 'pt-bookings', 'vouchers', 'notifications', 'trainer', 'reports'];
  }
  if (path.includes('/members')) return ['members', 'overview', 'profile', 'reports'];
  if (path.includes('/notifications')) return ['notifications'];
  if (path.includes('/auth/me/profile')) return ['auth', 'profile'];
  return ['overview'];
}

let sharedBroadcastChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedBroadcastChannel;
}

export function emitRealtimeSync(scopes: readonly string[], broadcast = true): void {
  if (typeof window === 'undefined' || scopes.length === 0) return;
  invalidateClientApiCache();
  window.dispatchEvent(new CustomEvent(REALTIME_EVENT_NAME, { detail: { scopes: [...scopes] } }));
  if (broadcast) {
    try {
      getBroadcastChannel()?.postMessage({
        type: 'SYNC',
        scopes: [...scopes],
        ts: Date.now(),
      });
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts
    }
  }
}

export function useRealtimeListener(targetScopes: readonly string[], onSync: () => void): void {
  const callbackRef = useRef(onSync);
  callbackRef.current = onSync;
  const scopeKey = targetScopes.join(',');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const allowed = new Set(scopeKey.split(',').filter(Boolean));
    let timer: number | null = null;

    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ scopes?: string[] }>).detail;
      const incoming = detail?.scopes ?? [];
      if (allowed.size === 0 || incoming.some((s) => allowed.has(s))) {
        if (timer !== null) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          timer = null;
          callbackRef.current();
        }, 120);
      }
    };

    window.addEventListener(REALTIME_EVENT_NAME, handler);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener(REALTIME_EVENT_NAME, handler);
    };
  }, [scopeKey]);
}

export function RealtimeBridge() {
  const queryClient = useQueryClient();
  const [authVersion, setAuthVersion] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAuthChanged = () => setAuthVersion((v) => v + 1);
    window.addEventListener('fitcore:auth-changed', onAuthChanged);
    return () => window.removeEventListener('fitcore:auth-changed', onAuthChanged);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const invalidateScopes = (scopes: string[]) => {
      invalidateClientApiCache();
      const keys = mapScopesToQueryKeys(scopes);
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey });
      }
      window.dispatchEvent(new CustomEvent(REALTIME_EVENT_NAME, { detail: { scopes } }));
    };

    // 1. Broadcast local API mutations across open browser tabs immediately
    registerClientMutationListener((url) => {
      const scopes = resolveClientScopesFromUrl(url);
      try {
        getBroadcastChannel()?.postMessage({ type: 'SYNC', scopes, ts: Date.now() });
      } catch {
        // Ignore BroadcastChannel errors
      }
    });

    // 2. Listen for cross-tab BroadcastChannel updates (0ms between tabs)
    const bc = getBroadcastChannel();
    const handleBcMessage = (event: MessageEvent<{ type?: string; scopes?: string[] }>) => {
      const scopes = event.data?.scopes;
      if (Array.isArray(scopes) && scopes.length > 0) {
        invalidateScopes(scopes);
      }
    };
    bc?.addEventListener('message', handleBcMessage);

    // 3. Connect Server-Sent Events (SSE) stream with auto-reconnect backoff
    let eventSource: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let retryDelayMs = 2_000;
    let disposed = false;

    const connectSse = () => {
      if (disposed || typeof EventSource === 'undefined') return;
      const token = getAccessToken();
      const streamUrl = token
        ? `${API_BASE_URL}/realtime/stream?token=${encodeURIComponent(token)}`
        : `${API_BASE_URL}/realtime/stream`;

      try {
        const es = new EventSource(streamUrl);
        eventSource = es;

        es.addEventListener('connected', () => {
          retryDelayMs = 2_000;
        });

        es.addEventListener('invalidate', (ev: MessageEvent<string>) => {
          try {
            const data = JSON.parse(ev.data) as { scopes?: string[] };
            if (Array.isArray(data.scopes) && data.scopes.length > 0) {
              invalidateScopes(data.scopes);
            }
          } catch {
            // Ignore malformed payload
          }
        });

        es.addEventListener('notification', (ev: MessageEvent<string>) => {
          try {
            const data = JSON.parse(ev.data) as { scopes?: string[]; title?: string };
            invalidateScopes(data.scopes ?? ['notifications', 'overview']);
            if (data.title) {
              toast.info('Thông báo mới', data.title);
            }
          } catch {
            // Ignore malformed payload
          }
        });

        es.onerror = () => {
          es.close();
          eventSource = null;
          if (!disposed) {
            reconnectTimer = window.setTimeout(connectSse, retryDelayMs);
            retryDelayMs = Math.min(30_000, Math.round(retryDelayMs * 1.6));
          }
        };
      } catch {
        // Ignore EventSource construction failures in unsupported browsers
      }
    };

    connectSse();

    return () => {
      disposed = true;
      registerClientMutationListener(null);
      bc?.removeEventListener('message', handleBcMessage);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      eventSource?.close();
    };
  }, [queryClient, authVersion]);

  return null;
}
