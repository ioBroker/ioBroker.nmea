// Helps to identify the senders of PGNs that canboat has no definition for.
//
// The PGN number of a proprietary message says nothing about who sent it: every manufacturer may
// use the proprietary ranges. The sender is in the first two payload bytes: 11 bits manufacturer
// code, 2 reserved bits and 3 bits industry code (4 = marine). In a fast-packet the payload of the
// first frame starts after a sequence/frame-counter byte and a length byte.

import { getEnumerationName } from '@canboat/ts-pgns';

/** PGN 61184 and 65280–65535: proprietary single-frame messages. */
function isSingleFrameProprietary(pgn: number): boolean {
    return pgn === 61184 || (pgn >= 65280 && pgn <= 65535);
}

/** PGN 126720 and 130816–131071: proprietary fast-packet messages. */
function isFastPacketProprietary(pgn: number): boolean {
    return pgn === 126720 || (pgn >= 130816 && pgn <= 131071);
}

/**
 * Payload bytes of one line in the Yacht Devices RAW format ("hh:mm:ss.sss R 19F51323 01 02 …").
 *
 * @param line the line as received from the gateway
 * @returns the payload bytes or null if the line is not in that format
 */
export function payloadFromYdRaw(line: string): number[] | null {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4 || (parts[1] !== 'R' && parts[1] !== 'T')) {
        return null;
    }
    const bytes = parts.slice(3).map(hex => parseInt(hex, 16));
    return bytes.some(b => isNaN(b)) ? null : bytes;
}

export interface UnknownFrameInfo {
    /** Text for the log, e.g. `proprietary, manufacturer 229 "Garmin", industry 4 "Marine Industry"`. */
    text: string;
    /**
     * True for a later frame of a proprietary fast-packet: it does not carry the manufacturer, so it is
     * better to wait for the first frame of the next message before logging.
     */
    notFirstFrame: boolean;
}

/**
 * Describe a frame for which canboat has no definition.
 *
 * @param pgn the PGN of the frame
 * @param data the payload bytes of this single CAN frame
 * @returns the description and whether the frame is a later frame of a fast-packet
 */
export function describeUnknownFrame(pgn: number, data: number[]): UnknownFrameInfo {
    const hex = data.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    let offset: number;
    if (isSingleFrameProprietary(pgn)) {
        offset = 0;
    } else if (isFastPacketProprietary(pgn)) {
        if ((data[0] & 0x1f) !== 0) {
            return { text: `proprietary fast-packet, later frame; data: ${hex}`, notFirstFrame: true };
        }
        offset = 2;
    } else {
        return { text: `data: ${hex}`, notFirstFrame: false };
    }
    if (data.length < offset + 2) {
        return { text: `proprietary, too short for a manufacturer code; data: ${hex}`, notFirstFrame: false };
    }
    const word = data[offset] | (data[offset + 1] << 8);
    const manufacturerCode = word & 0x7ff;
    const industryCode = (word >> 13) & 0x7;
    const manufacturer = getEnumerationName('MANUFACTURER_CODE', manufacturerCode) ?? 'unknown';
    const industry = getEnumerationName('INDUSTRY_CODE', industryCode) ?? 'unknown';
    return {
        text: `proprietary, manufacturer ${manufacturerCode} "${manufacturer}", industry ${industryCode} "${industry}"; data: ${hex}`,
        notFirstFrame: false,
    };
}
