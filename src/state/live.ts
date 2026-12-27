import type { InteriorDto, ServerMessage } from '@warehoused/contracts';
import { api, refreshSession } from '../api/client';
import { useStore } from './store';

/** Keeps the live socket open while someone is signed in. Returns a function that closes it. */
export function connectLive(onSignedOut: () => void) {
  let socket: WebSocket | null = null, stopped = false, attempts = 0, seq = 0, timer: ReturnType<typeof setTimeout>;

  /** Building this connection was last told about. */
  let viewing: string | null = null;
  const view = () => {
    const s = useStore.getState(), want = s.ready && s.link === 'live' && s.inside ? s.siteId : null;
    if (want === viewing || socket?.readyState !== WebSocket.OPEN) return;
    viewing = want;
    socket.send(JSON.stringify({ t: 'view', siteId: want }));
    if (want) load(want);
  };
  const load = (siteId: string) => void api<InteriorDto>(`sites/${siteId}/interior`).then((d) => { if (viewing === siteId) useStore.getState().loadInterior(d); })
    .catch((e: Error) => { if (viewing === siteId) useStore.getState().toast('bad', `The inside could not be loaded: ${e.message}`); });
  const unwatch = useStore.subscribe(view);

  const open = () => {
    viewing = null;
    socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    let opened = false;
    socket.onopen = () => { opened = true; attempts = 0; socket!.send('{"t":"sync"}'); };
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data as string) as ServerMessage;
      if (message.t === 'snapshot') seq = message.seq;
      else if (message.t !== 'positions') {
        // A missed update means our picture is wrong, so ask for all of it again.
        if (message.seq !== seq + 1) { socket!.send('{"t":"sync"}'); return; }
        seq = message.seq;
      }
      useStore.getState().apply(message);
      // After a gap the positions may be stale too.
      if (message.t === 'snapshot' && viewing) load(viewing);
    };
    socket.onclose = async () => {
      if (stopped) return;
      useStore.setState({ link: 'lost' });
      // The browser hides why a socket was refused. An expired session is the usual reason.
      if (!opened || attempts === 0) {
        const res = await fetch('/api/v1/auth/me').catch(() => null);
        if (res?.status === 401 && !(await refreshSession())) { stopped = true; onSignedOut(); return; }
      }
      if (stopped) return;
      timer = setTimeout(open, Math.min(10_000, 500 * 2 ** attempts++) + Math.random() * 300);
    };
  };
  open();
  return () => { stopped = true; unwatch(); clearTimeout(timer); socket?.close(); };
}
