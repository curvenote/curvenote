import { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, EyeOff, GripVertical, Moon, Sun } from 'lucide-react';
import { Theme, ui, useDeploymentConfig, useTheme } from '@curvenote/scms-core';

type DevLink = NonNullable<ReturnType<typeof useDeploymentConfig>['devLinks']>[number];

const HIDDEN_KEY = 'scms-dev-bar:hidden';
const OFFSET_KEY = 'scms-dev-bar:offset';

type Offset = { x: number; y: number };

/**
 * A dark bar floating at the bottom of every page in local development: links to the local
 * tools (Mailpit, where every email lands, and the MinIO console). It shows only when the server
 * sends `devLinks`, which it does only in development.
 * Its handle drags it out of the way, and Hide hides it; this browser remembers both. It also
 * switches between light and dark, as the status bar's button does.
 */
export function DevBar() {
  const { devLinks } = useDeploymentConfig();
  const [theme, setTheme] = useTheme();
  const [noted, setNoted] = useState<DevLink | null>(null);
  const dark = theme === Theme.DARK;
  const [hidden, setHidden] = useState(false);
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const barRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: Offset; from: Offset; rect: DOMRect } | null>(null);

  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(HIDDEN_KEY) === '1');
      const saved = JSON.parse(window.localStorage.getItem(OFFSET_KEY) ?? 'null');
      if (typeof saved?.x === 'number' && typeof saved?.y === 'number') setOffset(saved);
    } catch {
      // No storage (a private window): the bar starts shown, in its usual place.
    }
  }, []);

  // A spot saved in a wider window can leave the bar off screen: bring it back in view when the
  // page loads or the window changes size (the saved spot stays as it was).
  useEffect(() => {
    function keepOnScreen() {
      const rect = barRef.current?.getBoundingClientRect();
      if (!rect) return;
      // Wider (or taller) than the window: keep its start on screen, rather than chase both edges.
      const over = (start: number, end: number, size: number) =>
        start < 0 || end - start > size ? -start : end > size ? size - end : 0;
      const dx = over(rect.left, rect.right, window.innerWidth);
      const dy = over(rect.top, rect.bottom, window.innerHeight);
      if (dx || dy) setOffset((o) => ({ x: o.x + dx, y: o.y + dy }));
    }
    keepOnScreen();
    window.addEventListener('resize', keepOnScreen);
    return () => window.removeEventListener('resize', keepOnScreen);
  }, [offset, hidden]);

  function remember(key: string, value: string | null) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch {
      // Only remembered for this page.
    }
  }

  function hide(value: boolean) {
    setHidden(value);
    remember(HIDDEN_KEY, value ? '1' : null);
  }

  function startDrag(event: React.PointerEvent) {
    if (!barRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      start: { x: event.clientX, y: event.clientY },
      from: offset,
      rect: barRef.current.getBoundingClientRect(),
    };
  }

  function moveDrag(event: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    // The whole bar stays on screen.
    const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
    const dx = clamp(event.clientX - d.start.x, -d.rect.left, window.innerWidth - d.rect.right);
    const dy = clamp(event.clientY - d.start.y, -d.rect.top, window.innerHeight - d.rect.bottom);
    setOffset({ x: d.from.x + dx, y: d.from.y + dy });
  }

  function endDrag() {
    if (!drag.current) return;
    drag.current = null;
    remember(OFFSET_KEY, JSON.stringify(offset));
  }

  if (!devLinks?.length) return null;

  // Above dialogs, and clickable while one is open (a modal turns pointer events off outside it),
  // so Mailpit is a click away while a code dialog waits.
  return (
    <div
      data-dev-bar
      className="fixed bottom-10 left-1/2 z-[70] -translate-x-1/2 pointer-events-auto print:hidden"
    >
      <div ref={barRef} style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}>
        {hidden ? (
          <button
            type="button"
            onClick={() => hide(false)}
            className="bg-[#17141a]/85 border border-white/20 px-3 py-1 text-[11px] text-white shadow-lg backdrop-blur"
          >
            Show dev bar
          </button>
        ) : (
          <div
            role="toolbar"
            aria-label="Development tools"
            className="flex items-center gap-0.5 bg-[#17141a]/90 border border-white/20 p-1 text-xs text-white shadow-2xl backdrop-blur"
          >
            <span
              title="Drag to move"
              aria-hidden
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="flex items-center px-0.5 h-8 select-none touch-none cursor-grab text-white/40 hover:text-white active:cursor-grabbing"
            >
              <GripVertical className="size-4" />
            </span>
            <button
              type="button"
              onClick={() => hide(true)}
              title="Hide this bar"
              aria-label="Hide this bar"
              className="flex items-center px-2 h-8 text-white/60 hover:bg-white/10 hover:text-white"
            >
              <EyeOff className="size-3.5" />
            </button>
            <span className="px-2 font-semibold tracking-wide uppercase text-[10px] text-amber-300">
              Dev
            </span>
            {devLinks.map((link) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noreferrer"
                // A link with a note shows it first; the dialog opens the link.
                onClick={(e) => {
                  if (!link.note) return;
                  e.preventDefault();
                  setNoted(link);
                }}
                className="flex gap-1.5 items-center px-2.5 h-8 hover:bg-white/10"
              >
                {link.label} <ExternalLink className="size-3.5 text-white/60" aria-hidden />
              </a>
            ))}
            <span className="mx-0.5 w-px h-4 bg-white/15" aria-hidden />
            <button
              type="button"
              onClick={() => setTheme((t) => (t === Theme.DARK ? Theme.LIGHT : Theme.DARK))}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex items-center px-2 h-8 text-white/70 hover:bg-white/10 hover:text-white"
            >
              {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            </button>
          </div>
        )}
      </div>
      <DevLinkNote link={noted} onClose={() => setNoted(null)} />
    </div>
  );
}

/** What to know before opening a dev link (a login, how to start the tool), then a way on. */
function DevLinkNote({ link, onClose }: { link: DevLink | null; onClose: () => void }) {
  return (
    <ui.Dialog open={!!link} onOpenChange={(open) => !open && onClose()}>
      <ui.DialogContent className="max-w-sm">
        <ui.DialogHeader>
          <ui.DialogTitle>{link?.label}</ui.DialogTitle>
          <ui.DialogDescription>{link?.note?.text}</ui.DialogDescription>
        </ui.DialogHeader>
        <dl className="grid gap-2 text-sm">
          {link?.note?.fields.map((field) => (
            <div key={field.label} className="flex gap-2 items-center">
              <dt className="w-20 text-muted-foreground shrink-0">{field.label}</dt>
              <dd className="flex flex-1 gap-1 items-center min-w-0">
                <code className="flex-1 px-2 py-1 font-mono text-xs truncate rounded bg-muted">
                  {field.value}
                </code>
                <ui.Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Copy ${field.label.toLowerCase()}`}
                  onClick={() =>
                    navigator.clipboard
                      ?.writeText(field.value)
                      .then(() => ui.toastSuccess(`${field.label} copied`))
                      .catch(() => {})
                  }
                >
                  <Copy />
                </ui.Button>
              </dd>
            </div>
          ))}
        </dl>
        <ui.DialogFooter>
          <ui.Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </ui.Button>
          <ui.Button asChild size="sm">
            <a href={link?.url} target="_blank" rel="noreferrer" onClick={onClose}>
              Open {link?.label} <ExternalLink />
            </a>
          </ui.Button>
        </ui.DialogFooter>
      </ui.DialogContent>
    </ui.Dialog>
  );
}
