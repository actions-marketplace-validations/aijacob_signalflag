/**
 * Shared JSDoc types for detectors.
 *
 * @typedef {object} CapturedRequest
 * @property {string} url
 * @property {string} method
 * @property {string|null} postData
 * @property {string} resourceType
 * @property {number} time       ms since the page load started
 * @property {string} phase      load | accept | accept-reload | reject | reject-reload | simulate:<target>
 *
 * @typedef {'library'|'init'|'event'|'echo'} HitKind
 *   library: the vendor script loaded
 *   init:    a per-ID configuration fetch (for example Meta signals/config)
 *   event:   a tracking call that reports an event
 *   echo:    a secondary call for the same event (ignored for counting)
 *
 * @typedef {object} Hit
 * @property {string} vendor      detector id, for example "meta"
 * @property {HitKind} kind
 * @property {string|null} tagId  pixel, measurement or container ID
 * @property {string|null} [event]
 * @property {boolean} [isPageView]
 * @property {string|null} [eventId]   deduplication ID (Meta eid, TikTok event_id)
 * @property {string|null} [value]
 * @property {string|null} [currency]
 * @property {Record<string, string>} [params]  event parameters, flattened
 * @property {{gcs?: string, gcd?: string}|null} [consent]
 *
 * @typedef {object} Detector
 * @property {string} id
 * @property {string} name
 * @property {'ads'|'analytics'|'tag-manager'} category
 * @property {string[]} globals   window properties that indicate the library is present
 * @property {(req: CapturedRequest) => Hit[]} match
 */

export {};
