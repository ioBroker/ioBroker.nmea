/**
 * Values of decoded PGNs that are no measurement.
 *
 * canboatjs leaves out the "not available" values of NMEA 2000 (the three highest raw values of a field), but devices
 * also send values just below them: an echo sounder that finds no bottom sends e.g. 0xFFFFFFFC × 0.01 m =
 * 42 949 672.92 m as the depth of PGN 128267. Such a field is taken out before anything uses it - the states, the
 * corrected depth, the anchor tracker and Signal K.
 *
 * No imports: the test loads the compiled file alone.
 */

/** Meters: the deepest point of the oceans is less than 11 km, a deeper value is no depth */
export const MAX_DEPTH = 11_000;

/**
 * A depth as it may be used
 *
 * @param depth meters
 */
export function isPlausibleDepth(depth: unknown): depth is number {
    return typeof depth === 'number' && Number.isFinite(depth) && depth >= 0 && depth <= MAX_DEPTH;
}

/**
 * Removes the fields of a decoded PGN that are no measurement
 *
 * @param pgn number of the PGN
 * @param fields the decoded fields; changed
 * @returns the names of the removed fields
 */
export function dropImplausibleFields(pgn: number, fields: Record<string, unknown>): string[] {
    const dropped: string[] = [];
    if (pgn === 128267 && fields.depth !== undefined && fields.depth !== null && !isPlausibleDepth(fields.depth)) {
        delete fields.depth;
        dropped.push('depth');
    }
    return dropped;
}
