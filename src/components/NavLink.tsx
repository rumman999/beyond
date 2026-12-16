import { router, type Href } from 'expo-router';
import type { MouseEvent, ReactNode } from 'react';
import { BASE_PATH } from '@/lib/config';

// expo-router's <Link> renders through react-native-web on the web and drops many Tailwind
// classes (flex, borders, sizes). This is a plain <a> that keeps every class and still
// navigates inside the app without a page reload.
export function NavLink({ href, className, children, label }: { href: string; className?: string; children: ReactNode; label?: string }) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // let "open in new tab" work
    e.preventDefault();
    router.push(href as Href);
  };
  return (
    <a href={`${BASE_PATH}${href}`} onClick={onClick} className={className} aria-label={label}>
      {children}
    </a>
  );
}
