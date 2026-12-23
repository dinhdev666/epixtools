import type { APIRoute } from 'astro';
import { LOCALE_CODES } from '@/i18n/config';
import type { LocaleCode } from '@/i18n/config';
import { buildToolSearchIndex } from '@/lib/search/build';

export function getStaticPaths() {
  return LOCALE_CODES.map((locale) => ({
    params: { locale },
    props: { locale },
  }));
}

export const GET: APIRoute = ({ props }) => {
  const index = buildToolSearchIndex(props.locale as LocaleCode);
  return new Response(JSON.stringify(index), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
