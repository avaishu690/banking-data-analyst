import { useState, type RefObject } from 'react';
import type { ChatResult } from '@bda/shared';
import { copyNodeAsImage, copyText } from '../../utils/clipboard';
import { toCsv, toJson } from '../../utils/exporters';

interface Props {
  result: ChatResult;
  visualRef: RefObject<HTMLDivElement | null>;
  hasVisual: boolean;
}

export function CopyMenu({ result, visualRef, hasVisual }: Props) {
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);

  const run = async (label: string, action: () => Promise<string | void>) => {
    try {
      const outcome = await action();
      setStatus({ text: outcome === 'downloaded' ? 'Image downloaded' : `${label} copied`, ok: true });
    } catch {
      setStatus({ text: 'Copy failed: clipboard access was denied', ok: false });
    }
    window.setTimeout(() => setStatus(null), 2000);
  };

  return (
    <div className="copy-menu">
      <button type="button" onClick={() => run('Answer', () => copyText(result.answer))}>Copy answer</button>
      {result.rows.length > 0 && (
        <>
          <button type="button" onClick={() => run('CSV', () => copyText(toCsv(result.columns, result.rows)))}>Copy CSV</button>
          <button type="button" onClick={() => run('JSON', () => copyText(toJson(result.columns, result.rows)))}>Copy JSON</button>
        </>
      )}
      {hasVisual && (
        <button
          type="button"
          onClick={() =>
            run('Visual', async () => {
              if (!visualRef.current) throw new Error('Nothing to copy');
              return copyNodeAsImage(visualRef.current, 'analysis');
            })
          }
        >
          Copy visual (PNG)
        </button>
      )}
      {status && (
        <span className={`copy-status${status.ok ? '' : ' failed'}`} role="status">
          {status.text}
        </span>
      )}
    </div>
  );
}
