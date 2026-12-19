import { ChevronDown, ExternalLink, ImageIcon, LoaderCircle, Paperclip } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { emailTime, getEmailView, type EmailView, type EmailViewMessage } from '@/lib/api';

const URL_RE = /(https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?])/g;

/** Plain text with links he can tap. */
function Linked({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="break-all text-coral underline">{p}</a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** The real look of the email, in a sandbox: no scripts, no access to Beyond, pictures only when he asks. */
function Original({ html, images }: { html: string; images: boolean }) {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${images ? ' https: http:' : ''};`;
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">`
    + '<base target="_blank"><style>body{margin:12px;font:14px/1.5 -apple-system,system-ui,sans-serif;color:#222;overflow-wrap:anywhere}'
    + 'img{max-width:100%;height:auto}table{max-width:100%!important}</style></head><body>' + html + '</body></html>';
  return (
    <iframe
      title="Original email"
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      srcDoc={doc}
      referrerPolicy="no-referrer"
      className="h-[60vh] max-h-[520px] w-full rounded-xl border border-line bg-white"
    />
  );
}

function Message({ m, clamp }: { m: EmailViewMessage; clamp: boolean }) {
  const [all, setAll] = useState(!clamp);
  const long = m.text.split('\n').length > 6 || m.text.length > 400;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-ink-soft">
        <span className="font-semibold text-ink">{m.mine ? 'You' : m.from_name}</span> · {emailTime(m.date)}
      </p>
      <p className={`whitespace-pre-wrap text-sm leading-6 text-ink ${!all && long ? 'line-clamp-6' : ''}`}>
        <Linked text={m.text || '(no text)'} />
      </p>
      {!all && long ? (
        <button type="button" onClick={() => setAll(true)} className="w-fit text-sm font-medium text-coral">Show all</button>
      ) : null}
    </div>
  );
}

function Body({ view, clamp }: { view: EmailView; clamp: boolean }) {
  const [original, setOriginal] = useState(false);
  const [images, setImages] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const latest = view.messages[view.messages.length - 1];
  const older = view.messages.slice(0, -1);
  const files = view.messages.flatMap((m) => m.attachments);
  const btn = 'flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium text-ink';

  return (
    <div className="flex flex-col gap-3 pt-1">
      {original && latest.html ? <Original html={latest.html} images={images} /> : <Message m={latest} clamp={clamp} />}
      {original && latest.hidden_images ? (
        <p className="text-xs text-ink-soft">{latest.hidden_images} pasted {latest.hidden_images === 1 ? 'picture' : 'pictures'}: open in Gmail to see.</p>
      ) : null}

      {files.length ? (
        <ul className="flex flex-col gap-1">
          {files.map((f, i) => (
            <li key={i}>
              <a href={view.gmail_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm text-ink">
                <Paperclip size={14} className="shrink-0 text-ink-soft" aria-hidden />
                <span className="truncate">{f.name}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      {older.length ? (
        earlier ? (
          <div className="flex flex-col gap-3 border-l-2 border-line pl-3">
            {view.total > view.messages.length ? <p className="text-xs text-ink-soft">Older messages are in Gmail.</p> : null}
            {older.map((m, i) => <Message key={i} m={m} clamp />)}
          </div>
        ) : (
          <button type="button" onClick={() => setEarlier(true)} className="w-fit text-sm font-medium text-coral">
            Earlier in this thread ({view.total - 1})
          </button>
        )
      ) : null}

      <div className="flex flex-wrap gap-2">
        {latest.html ? (
          <button type="button" onClick={() => setOriginal(!original)} className={btn}>
            {original ? 'Plain text' : 'Original look'}
          </button>
        ) : null}
        {original && !images ? (
          <button type="button" onClick={() => setImages(true)} className={btn} title="Loading pictures can tell the sender you opened it">
            <ImageIcon size={14} aria-hidden /> Show images
          </button>
        ) : null}
        <a href={view.gmail_url} target="_blank" rel="noopener noreferrer" className={btn}>
          <ExternalLink size={14} aria-hidden /> Open in Gmail
        </a>
      </div>
    </div>
  );
}

/** Their email, word for word, loaded when opened. Card mode collapses; page mode stays open. */
export function EmailPeek({ threadId, open, onToggle, label, clamp = false }: {
  threadId: string; open: boolean; onToggle?: () => void; label?: ReactNode; clamp?: boolean;
}) {
  const [view, setView] = useState<EmailView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || view) return;
    let live = true;
    getEmailView(threadId).then((r) => {
      if (!live) return;
      if (r.data) setView(r.data);
      else setError(r.error ?? 'Couldn’t open this email.');
    });
    return () => {
      live = false;
    };
  }, [open, threadId, view]);

  return (
    <div className="flex flex-col">
      {onToggle ? (
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex h-8 w-fit items-center gap-1 text-sm font-medium text-coral">
          {label ?? (open ? 'Hide' : 'Read email')}
          <ChevronDown size={16} aria-hidden className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
        </button>
      ) : null}
      {/* Height animates from 0 to its content (grid rows 0fr → 1fr). */}
      <div className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="min-h-0 overflow-hidden">
          {/* Once loaded it stays mounted, so closing animates instead of vanishing. */}
          {view ? (
            <Body view={view} clamp={clamp} />
          ) : !open ? null : error ? (
            <p className="py-2 text-sm text-ink-soft">{error}</p>
          ) : (
            <p className="flex items-center gap-2 py-2 text-sm text-ink-soft">
              <LoaderCircle size={15} className="animate-spin" aria-hidden /> Opening the email…
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
