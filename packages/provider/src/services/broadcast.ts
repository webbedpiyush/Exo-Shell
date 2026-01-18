/**
 * Broadcast helper for WebSocket events.
 */

type Broadcaster = (event: string, data: unknown) => void;

let broadcaster: Broadcaster | null = null;

export function setBroadcaster(fn: Broadcaster): void {
    broadcaster = fn;
}

export function broadcastEvent(event: string, data: unknown): void {
    if (broadcaster) {
        broadcaster(event, data);
    }
}
