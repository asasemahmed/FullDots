import { useEffect, useState } from 'react';
import type { Receipt, ReceiptLine } from '../../shared/receipt';
import { api } from '../api';

export type ChatReceipts = ReadonlyMap<string, readonly ReceiptLine[]>;

/** The receipts of a chat by reply. `latest` is its newest reply, empty while a Dot still writes. */
export function useReceipts(threadId: string, latest: string): ChatReceipts {
  const [receipts, setReceipts] = useState<ChatReceipts>(new Map());
  useEffect(() => {
    if (!latest) return;
    let current = true;
    api<{ receipts: Receipt[] }>(
      `/conversations/${encodeURIComponent(threadId)}/receipts`,
    )
      .then(
        (data) =>
          current &&
          setReceipts(
            new Map(data.receipts.map((item) => [item.messageId, item.lines])),
          ),
      )
      // The chat works without them, and the next reply asks again.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [threadId, latest]);
  return receipts;
}
