import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const nearBottom = (node: HTMLElement) => node.scrollHeight - node.clientHeight - node.scrollTop <= 24;
const messageRows = (node: HTMLElement) => Array.from(node.querySelectorAll<HTMLElement>('[data-conversation-message-id]'));

export function ConversationMessageViewport({ messageIds, label, children }: {
  messageIds: string[];
  label: string;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const previousIds = useRef<string[] | null>(null);
  const anchor = useRef<{ id?: string; offset: number; scrollTop: number; atBottom: boolean } | undefined>(undefined);
  const unseen = useRef(new Set<string>());
  const [showJump, setShowJump] = useState(false);

  function recordViewport() {
    const node = viewport.current;
    if (!node) return;
    const top = node.getBoundingClientRect().top;
    const bottom = top + node.clientHeight;
    const rows = messageRows(node);
    const row = rows.find((entry) => entry.getBoundingClientRect().bottom > top);
    anchor.current = {
      id: row?.dataset.conversationMessageId,
      offset: row ? row.getBoundingClientRect().top - top : 0,
      scrollTop: node.scrollTop,
      atBottom: nearBottom(node),
    };
    if (anchor.current.atBottom) unseen.current.clear();
    if (unseen.current.size) {
      const below = new Set(rows.filter((entry) => entry.getBoundingClientRect().bottom > bottom)
        .map((entry) => entry.dataset.conversationMessageId));
      for (const id of unseen.current) if (!below.has(id)) unseen.current.delete(id);
    }
    setShowJump(Boolean(unseen.current.size));
  }

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const before = previousIds.current;
    if (before?.length === messageIds.length && before.every((id, index) => id === messageIds[index])) return;
    const snapshot = anchor.current;
    if (!before?.length || snapshot?.atBottom || !snapshot) {
      node.scrollTop = node.scrollHeight;
      unseen.current.clear();
    } else {
      const top = node.getBoundingClientRect().top;
      const sameRow = messageRows(node).find((row) => row.dataset.conversationMessageId === snapshot.id);
      // Keep the same visible row/offset, even if preceding rows were inserted or shortened.
      if (sameRow) node.scrollTop += sameRow.getBoundingClientRect().top - top - snapshot.offset;
      else node.scrollTop = snapshot.scrollTop;

      const lastKnownIndex = messageIds.lastIndexOf(before[before.length - 1]);
      if (lastKnownIndex >= 0) {
        const known = new Set(before);
        for (const id of messageIds.slice(lastKnownIndex + 1)) if (!known.has(id)) unseen.current.add(id);
      }
    }
    previousIds.current = messageIds;
    recordViewport();
  }, [messageIds]);

  function jumpToLatest() {
    const node = viewport.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
    node.focus({ preventScroll: true });
    recordViewport();
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={viewport} role="region" aria-label={label} tabIndex={0} onScroll={recordViewport}
        className="max-h-[380px] space-y-2.5 overflow-y-auto p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset">
        {children}
      </div>
      {showJump && (
        <>
          <span role="status" className="sr-only">New messages below.</span>
          <button type="button" onClick={jumpToLatest}
            className="workspace-button absolute bottom-3 right-3 bg-white shadow-md">
            Jump to latest
          </button>
        </>
      )}
    </div>
  );
}
