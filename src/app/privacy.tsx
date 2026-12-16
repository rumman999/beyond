import type { Metadata } from 'expo-router/server';
import type { ReactNode } from 'react';
import { CONTACT_EMAIL } from '@/lib/config';

export function generateMetadata(): Metadata {
  return { title: 'Privacy policy · Beyond', description: 'How Beyond handles your Google data.' };
}

const UPDATED = '16 December 2026';

function H({ children }: { children: ReactNode }) {
  return <h2 className="mt-6 text-lg font-semibold text-ink">{children}</h2>;
}
function P({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-sm leading-6 text-ink">{children}</p>;
}
function Li({ children }: { children: ReactNode }) {
  return <li className="text-sm leading-6 text-ink">{children}</li>;
}

export default function Privacy() {
  return (
    <div className="h-full min-h-0 flex-1 overflow-y-auto">
    <main className="safe-top mx-auto w-full max-w-2xl px-5 pb-16 pt-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-coral">Beyond</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight text-ink">Privacy policy</h1>
      <p className="mt-1 text-xs text-ink-soft">Last updated {UPDATED}</p>

      <P>
        Beyond is a private, single-user assistant. Only one allowlisted Google account can sign in. It reads that
        account&apos;s Gmail, Google Calendar and Google Drive to prepare briefings and drafts, and it never sends,
        books or changes anything unless the user approves it.
      </P>

      <H>What Beyond accesses</H>
      <ul className="mt-2 list-disc pl-5">
        <Li>Gmail: reads messages to find emails that need a reply, follow-ups and receipts, and sends replies the user approves.</Li>
        <Li>Google Calendar: reads events for briefings and meeting prep, and creates or moves events the user approves.</Li>
        <Li>Google Drive: saves receipts into folders that Beyond creates. It can only see files it created itself.</Li>
        <Li>Basic profile: name and email address, to sign in.</Li>
      </ul>

      <H>How the data is used</H>
      <P>
        Data is used only to provide Beyond&apos;s features to the signed-in user: briefings, drafted replies,
        follow-ups, meeting notes, goal tracking and spending summaries. It is not sold, not used for advertising and not
        shared with anyone except the service providers below, which process it on Beyond&apos;s behalf.
      </P>

      <H>Where data is stored</H>
      <P>
        Beyond stores drafts, settings and summaries in a Supabase database. The Google sign-in token is stored
        encrypted in Supabase Vault and is never sent to the browser. Full mailboxes are not copied; drafts and logs are
        deleted after 90 days.
      </P>

      <H>AI processing</H>
      <P>
        To draft replies and write summaries, the relevant text (for example an email thread) is sent to an AI model
        provider: Google Gemini, Groq or OpenRouter. Some of these providers&apos; free plans may use submitted text to
        improve their models. Only the text needed for the task is sent.
      </P>

      <H>Google API Services User Data Policy</H>
      <P>
        Beyond follows the{' '}
        <a
          className="text-coral underline"
          href="https://developers.google.com/terms/api-services-user-data-policy"
          target="_blank"
          rel="noreferrer"
        >
          Google API Services User Data Policy
        </a>{' '}
        for access, storage and transfer of Google user data. While Beyond runs on free AI plans (see above), it cannot
        guarantee that providers will not use submitted text to improve their models. Before Beyond is used with real
        account data, it will switch to paid AI plans that do not train on submitted data, and this section will be
        updated.
      </P>

      <H>Your control</H>
      <P>
        You can disconnect Beyond at any time from your Google Account → Security → Third-party apps with account access.
        Signing out of Beyond and asking the owner to delete your data removes everything Beyond stored.
      </P>

      <H>Contact</H>
      <P>
        Questions about this policy: <a className="text-coral underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </P>
    </main>
    </div>
  );
}
