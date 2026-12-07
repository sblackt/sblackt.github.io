// Client for the Rodney sensor hub (self-hosted, read-only, served via Tailscale Funnel).
// One request for every card's data, one request per history series, and a live stream.
// Exposes window.SensorHub = { API, batch, history, LiveStream }.
(function (global) {
    'use strict';

    const API = 'https://stonehedge.tail2c6181.ts.net/sensors/api/v2/sblackt';

    async function getJSON(url) {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) {
            throw new Error(`Request failed (${response.status})`);
        }
        return response.json();
    }

    // feeds: [{ id, limit }]  ->  { [id]: [{ value, createdAt }] }  (newest first, raw values)
    async function batch(feeds) {
        const spec = feeds.map(feed => `${feed.id}:${feed.limit}`).join(',');
        const raw = await getJSON(`${API}/batch?feeds=${encodeURIComponent(spec)}`);
        const out = {};
        for (const feed of feeds) {
            const rows = Array.isArray(raw[feed.id]) ? raw[feed.id] : [];
            out[feed.id] = rows
                .map(row => ({ value: Number.parseFloat(row.value), createdAt: row.created_at }))
                .filter(row => Number.isFinite(row.value) && row.createdAt);
        }
        return out;
    }

    // -> [{ timestamp (ms), value }]  oldest first, raw values.
    // bucketSec > 0 averages on the server (one point per bucket).
    async function history(feedId, { start, end, bucketSec = 0 } = {}) {
        const params = new URLSearchParams({ feed: feedId, start: toIso(start) });
        if (end) params.set('end', toIso(end));
        if (bucketSec) params.set('bucket', String(Math.round(bucketSec)));
        const payload = await getJSON(`${API}/history?${params.toString()}`);
        return (payload.points || [])
            .map(point => ({ timestamp: point[0], value: point[1] }))
            .filter(point => Number.isFinite(point.timestamp) && Number.isFinite(point.value));
    }

    function toIso(date) {
        return (date instanceof Date ? date : new Date(date)).toISOString();
    }

    // Live readings over Server-Sent Events. EventSource reconnects on its own;
    // the page stops it while hidden (iOS drops background connections anyway).
    class LiveStream {
        constructor({ onReading, onStatus } = {}) {
            this.onReading = onReading || (() => {});
            this.onStatus = onStatus || (() => {});
            this.source = null;
            this.connected = false;
        }

        get supported() {
            return typeof global.EventSource === 'function';
        }

        start() {
            if (!this.supported || this.source) return;
            this.source = new EventSource(`${API}/stream`);
            this.source.onopen = () => this.setConnected(true);
            this.source.onerror = () => this.setConnected(false);
            this.source.onmessage = event => {
                try {
                    const reading = JSON.parse(event.data);
                    if (reading && reading.feed) this.onReading(reading);
                } catch (error) {
                    console.warn('Bad live reading', error);
                }
            };
        }

        stop() {
            if (this.source) {
                this.source.close();
                this.source = null;
            }
            this.setConnected(false);
        }

        setConnected(connected) {
            if (connected === this.connected) return;
            this.connected = connected;
            this.onStatus(connected);
        }
    }

    global.SensorHub = { API, batch, history, LiveStream };
})(window);
