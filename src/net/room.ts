// 방 연결 (WebSocket). welcome 이 오면 풀리고, 거절·연결 실패는 Why 로 거절
import { newCode } from './code';
import { SERVER_URL, type InMsg, type PeerMsg, type Why } from './protocol';

const PING_MS = 30_000; // 서버가 자동으로 pong (요청 수에 안 셈)

export interface Net {
  code: string; seat: number; host: boolean; seats: Set<number>;
  send(m: PeerMsg): void;
  onMsg?: (m: InMsg) => void;
  close(): void;
}

export function connectRoom(code: string, create: boolean): Promise<Net> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${SERVER_URL}/ws/${code}${create ? '?create=1' : ''}`);
    let net: Net | undefined, ping = 0, bye = false;
    ws.onmessage = e => {
      if (e.data === 'pong') return;
      const m = JSON.parse(String(e.data)) as InMsg;
      if (!net) {
        if (m.t === 'welcome') {
          net = {
            code, seat: m.seat, host: m.host, seats: new Set(m.seats),
            send: x => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(x)); },
            close: () => { bye = true; ws.close(); },
          };
          ping = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), PING_MS);
          resolve(net);
        } else if (m.t === 'error') reject(m.why);
        return;
      }
      if (m.t === 'join') net.seats.add(m.seat);
      if (m.t === 'leave') net.seats.delete(m.seat);
      net.onMsg?.(m);
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (!net) reject('conn' satisfies Why);
      else if (!bye) net.onMsg?.({ t: 'lost' });
    };
  });
}

/** 새 코드로 방 만들기. 코드가 이미 있으면(taken) 다른 코드로 3번까지 */
export async function createRoom(): Promise<Net> {
  for (let i = 0; ; i++) {
    try { return await connectRoom(newCode(), true); }
    catch (why) { if (why !== 'taken' || i >= 2) throw why; }
  }
}
