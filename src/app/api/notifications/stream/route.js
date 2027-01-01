import { NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils.js';
import { listen } from '@/lib/notification-listener.js';

/**
 * GET /api/notifications/stream — Server-Sent Events for real-time notifications
 * Uses PG LISTEN/NOTIFY to push notifications to connected clients
 */
export async function GET(request) {
  const auth = await verifyAuth(request);
  if (!auth) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const userId = auth.userId;
  let stopListening = null;
  let heartbeatInterval = null;
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      const send = (event, data) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      // Send initial connected event
      send('connected', { userId, timestamp: new Date().toISOString() });

      // Heartbeat every 25s to keep connection alive
      heartbeatInterval = setInterval(() => {
        if (closed) { clearInterval(heartbeatInterval); return; }
        try {
          controller.enqueue(encoder.encode(`: heartbeat\n\n`));
        } catch {
          closed = true;
          clearInterval(heartbeatInterval);
        }
      }, 25000);

      // Listen for PG notifications
      try {
        const stop = await listen((payload) => {
          // Only forward notifications for this user
          if (!closed && payload.recipient_user_id === userId) send('notification', payload);
        }, () => cleanup());
        // The page may have been closed while this was connecting.
        if (closed) stop(); else stopListening = stop;
      } catch (err) {
        console.error('[SSE] PG LISTEN setup failed:', err.message);
        // Fallback: still keep the stream open for heartbeats
        // Client can fall back to polling
        send('error', { message: 'Real-time setup failed, falling back to polling' });
      }

      // Cleanup when stream closes
      function cleanup() {
        closed = true;
        if (heartbeatInterval) clearInterval(heartbeatInterval);
        stopListening?.();
        stopListening = null;
      }

      // Handle client disconnect via AbortSignal
      request.signal.addEventListener('abort', () => {
        cleanup();
        try { controller.close(); } catch {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
