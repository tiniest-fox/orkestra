/**
 * The one agent the engine ships, spelled here because nothing on the wire marks it out.
 *
 * **`GET /api/agents` carries it like any other**, `start: true` among them — and no
 * field says *this is the engine's own*, because there is no picker for such a field to
 * filter. The ask door on a trak at rest names it, where `POST /reenter` refuses every
 * other name; the screen and its route agree by both naming the same one rather than by
 * negotiating.
 *
 * It is a name and not a glyph: what mark it wears comes off the wire through
 * `agentGlyph`, for the reason `format/glyph.ts` carries at length.
 */
export const GENERIC_AGENT = "generic"
