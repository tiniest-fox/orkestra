// logic: the private resident memory a `/proc/<pid>/status` states.

/** `RssAnon` in bytes, or `undefined` where the file has no such field. */
export const rssAnonOf = (status: string): number | undefined => {
  const kib = /^RssAnon:\s*(\d+) kB$/mu.exec(status)?.[1]
  return kib === undefined ? undefined : Number(kib) * 1024
}
