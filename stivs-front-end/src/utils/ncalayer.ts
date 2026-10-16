// Signing with an ЭЦП through NCALayer (НУЦ РК), which runs locally and listens on a WebSocket.
// The browser only produces a CMS signature; checking it (certificate chain, revocation,
// IIN/BIN in the subject) is a backend job that is not connected yet (see registration).
const NCALAYER_URL = 'wss://127.0.0.1:13579/';

// Certificate policies: individual vs. employee of a legal entity (НУЦ РК key usage OIDs).
export const CERT_POLICY = {
  INDIVIDUAL: '1.2.398.3.3.4.1.1',
  LEGAL_ENTITY: '1.2.398.3.3.4.1.2',
} as const;

export class NcaLayerError extends Error {}

const toBase64 = (text: string): string => btoa(unescape(encodeURIComponent(text)));

export const signWithNcaLayer = (data: string, accountType: keyof typeof CERT_POLICY): Promise<string> =>
  new Promise((resolve, reject) => {
    let socket: WebSocket;
    try {
      socket = new WebSocket(NCALAYER_URL);
    } catch {
      reject(new NcaLayerError('Не удалось подключиться к NCALayer.'));
      return;
    }

    const timeout = window.setTimeout(() => {
      socket.close();
      reject(new NcaLayerError('NCALayer не ответил. Убедитесь, что программа запущена.'));
    }, 120_000);

    socket.onerror = () => {
      window.clearTimeout(timeout);
      reject(
        new NcaLayerError('NCALayer не запущен. Запустите NCALayer (его можно скачать на pki.gov.kz) и повторите попытку.'),
      );
    };

    socket.onopen = () => {
      socket.send(
        JSON.stringify({
          module: 'kz.gov.pki.knca.basics',
          method: 'sign',
          args: {
            allowedStorages: ['PKCS12', 'AKKaztokenStore', 'AKKZIDCardStore', 'AKEToken72KStore', 'AKJaCartaStore'],
            format: 'cms',
            data: toBase64(data),
            signingParams: { decode: true, encapsulate: true, digested: false, tsaProfile: {} },
            signerParams: { extKeyUsageOids: ['1.3.6.1.5.5.7.3.4'], iin: '', bin: '', chain: [], policyIds: [CERT_POLICY[accountType]] },
            locale: 'ru',
          },
        }),
      );
    };

    socket.onmessage = (event) => {
      let message: { status?: boolean; body?: { result?: string | string[] }; message?: string; code?: string };
      try {
        message = JSON.parse(event.data as string);
      } catch {
        return;
      }
      // The first message after connecting is NCALayer's version banner.
      if (message.status === undefined && !message.code) {
        return;
      }
      window.clearTimeout(timeout);
      socket.close();
      const result = message.body?.result;
      const signature = Array.isArray(result) ? result[0] : result;
      if (message.status && signature) {
        resolve(signature);
      } else {
        reject(new NcaLayerError(message.code === '500' || !message.message ? 'Подписание отменено.' : message.message));
      }
    };
  });
