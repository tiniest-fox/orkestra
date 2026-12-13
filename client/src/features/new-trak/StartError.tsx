import type { ReactNode } from "react"
import { RefusedError } from "../../api/http"
import RefusalNotice from "./RefusalNotice"

/**
 * Why the last start failed, over the field: the engine's refusal in its own words, or the
 * error's message where the request failed some other way. Nothing where it has not failed.
 */
const StartError = ({ error }: { readonly error: Error | undefined }): ReactNode =>
  error instanceof RefusedError ? (
    <div className="px-4 pb-3">
      <RefusalNotice refusal={error.refusal} />
    </div>
  ) : error === undefined ? undefined : (
    <p role="alert" className="px-4 pb-3 text-base text-tone-bad">
      {error.message}
    </p>
  )

export default StartError
