import { useEffect, useState } from 'react';
import { subscribeApiResponseErrors } from '../lib/api';

export function ApiResponseNotice() {
  const [visible, setVisible] = useState(false);
  useEffect(() => subscribeApiResponseErrors(() => setVisible(true)), []);
  if (!visible) return null;
  return (
    <section className="no-print border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <p role="alert">RabbitTree received an unexpected response from the server. Check any unsent changes before reloading.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="workspace-button" onClick={() => {
          if (window.confirm('Reload RabbitTree? Unsaved form entries may be lost.')) window.location.reload();
        }}>Reload page</button>
        <button type="button" className="workspace-button" onClick={() => setVisible(false)}>Dismiss</button>
      </div>
    </section>
  );
}
