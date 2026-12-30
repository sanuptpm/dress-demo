/** Errors and replies for the demo's request handlers, shaped like the real API's (FastAPI) answers. */
export class HttpError extends Error {
  status: number
  detail: unknown
  constructor(status: number, detail: unknown) {
    super(typeof detail === 'string' ? detail : 'Error')
    this.status = status
    this.detail = detail
  }
}

/** A reply with a status, headers or a file instead of plain JSON */
export class Reply {
  status: number
  data: unknown
  headers: Record<string, string>
  constructor(data: unknown, status = 200, headers: Record<string, string> = {}) {
    this.data = data
    this.status = status
    this.headers = headers
  }
}

export const fail = (status: number, detail: unknown): never => { throw new HttpError(status, detail) }
export const notFound = (what = 'Not found'): never => fail(404, what)

/** A file to download (the site's download() reads the name from content-disposition) */
export function file(content: BlobPart, name: string, type: string): Reply {
  return new Reply(new Blob([content], { type }), 200, { 'content-disposition': `attachment; filename="${name}"`, 'content-type': type })
}
