export const DEFAULT_THREAD_PAGE_SIZE = 50
export const THREAD_PAGE_SIZES = [10, 25, DEFAULT_THREAD_PAGE_SIZE, 100, 200]

/** @param {number | null | undefined} size */
export function getThreadPageSize (size) {
  return THREAD_PAGE_SIZES.includes(size) ? size : DEFAULT_THREAD_PAGE_SIZE
}

/**
 * @param {number | null | undefined} size
 * @param {number} unread
 */
export function getThreadPageLimit (size, unread) {
  return Math.max(getThreadPageSize(size), Math.min(unread || 0, 500))
}
