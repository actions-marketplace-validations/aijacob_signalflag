/** Event classification helpers shared by checks and the baseline. */

export const META_STANDARD_EVENTS = [
  'AddPaymentInfo',
  'AddToCart',
  'AddToWishlist',
  'CompleteRegistration',
  'Contact',
  'CustomizeProduct',
  'Donate',
  'FindLocation',
  'InitiateCheckout',
  'Lead',
  'PageView',
  'Purchase',
  'Schedule',
  'Search',
  'StartTrial',
  'SubmitApplication',
  'Subscribe',
  'ViewContent',
];

/** GA4 events sent automatically by gtag or enhanced measurement. */
export const GA4_AUTO_EVENTS = new Set([
  'page_view',
  'user_engagement',
  'scroll',
  'first_visit',
  'session_start',
  'click',
  'file_download',
  'form_start',
  'form_submit',
  'video_start',
  'video_progress',
  'video_complete',
  'view_search_results',
]);

export const ADS_VENDORS = new Set(['meta', 'google-ads', 'tiktok', 'linkedin', 'snap', 'x']);
export const ANALYTICS_VENDORS = new Set(['ga4', 'clarity', 'hotjar', 'yandex']);
export const GOOGLE_VENDORS = new Set(['ga4', 'google-ads']);

/**
 * Events whose timing varies between runs, so they are ignored for duplicate
 * counting and baselines.
 * @param {{vendor: string, event?: string|null}} h
 */
export function isNoiseEvent(h) {
  if (h.vendor === 'clarity' || h.vendor === 'hotjar') return true;
  if (h.vendor === 'yandex' && (h.event === 'hit' || h.event === 'params')) return true;
  if (h.vendor === 'ga4' && ['user_engagement', 'scroll', 'session_start', 'first_visit'].includes(String(h.event))) return true;
  return false;
}

/**
 * True for events that represent a conversion or a meaningful action, as
 * opposed to page views and automatic analytics events.
 * @param {{vendor: string, kind: string, event?: string|null, isPageView?: boolean}} h
 */
export function isConversionEvent(h) {
  if (h.kind !== 'event' || h.isPageView || isNoiseEvent(h)) return false;
  const ev = String(h.event || '');
  switch (h.vendor) {
    case 'meta':
      return ev !== 'ViewContent';
    case 'ga4':
      return !GA4_AUTO_EVENTS.has(ev);
    case 'google-ads':
      return ev.startsWith('conversion');
    case 'linkedin':
      return ev.startsWith('conversion');
    case 'tiktok':
      return !/^(viewcontent|clickbutton)$/i.test(ev);
    case 'snap':
      return ev !== 'PAGE_VIEW' && ev !== 'VIEW_CONTENT';
    case 'x':
      return true;
    case 'yandex':
      return ev.startsWith('goal:');
    default:
      return false;
  }
}

/** @param {{vendor: string, tagId?: string|null}} h */
export const tagKey = (h) => `${h.vendor}:${h.tagId ?? '?'}`;

/** @param {{vendor: string, tagId?: string|null, event?: string|null}} h */
export const eventKey = (h) => `${h.vendor}:${h.tagId ?? '?'}:${h.event ?? '?'}`;
