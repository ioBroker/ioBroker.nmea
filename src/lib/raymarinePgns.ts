// Definitions of Raymarine proprietary PGNs that canboat does not know (yet).
//
// They were worked out from a capture of a Raymarine network (AIS transceiver, Evolution pilot,
// plotter). 130934/130935 were checked against the standard PGNs 129809/129810 that the AIS
// transceiver sends for the same vessels: name, call sign, ship type, vendor and all four
// dimensions matched for every vessel. Bits are counted from the least significant bit of the
// first byte, as in canboat.

import { addCustomPgns } from '@canboat/canboatjs';

/** A field in the format of canboat.json (only what canboatjs needs to decode it). */
interface CustomField {
    Order: number;
    Id: string;
    Name: string;
    Description?: string;
    BitLength: number;
    BitOffset: number;
    BitStart: number;
    FieldType: string;
    Resolution?: number;
    Signed?: boolean;
    Unit?: string;
    Match?: number;
    LookupEnumeration?: string;
}

interface CustomPgn {
    PGN: number;
    Id: string;
    Description: string;
    Explanation: string;
    Priority: number;
    Type: 'Single' | 'Fast';
    Complete: boolean;
    FieldCount: number;
    Length: number;
    TransmissionIrregular?: boolean;
    Fields: CustomField[];
}

function field(
    order: number,
    id: string,
    name: string,
    bitOffset: number,
    bitLength: number,
    fieldType: string,
    extra: Partial<CustomField> = {},
): CustomField {
    return {
        Order: order,
        Id: id,
        Name: name,
        BitLength: bitLength,
        BitOffset: bitOffset,
        BitStart: bitOffset % 8,
        FieldType: fieldType,
        Resolution: 1,
        Signed: false,
        ...extra,
    };
}

/** Manufacturer code, reserved bits and industry code: the header of every proprietary PGN. */
function raymarineHeader(): CustomField[] {
    return [
        field(1, 'manufacturerCode', 'Manufacturer Code', 0, 11, 'LOOKUP', {
            Description: 'Raymarine',
            Match: 1851,
            LookupEnumeration: 'MANUFACTURER_CODE',
        }),
        field(2, 'reserved', 'Reserved', 11, 2, 'RESERVED'),
        field(3, 'industryCode', 'Industry Code', 13, 3, 'LOOKUP', {
            Description: 'Marine Industry',
            Match: 4,
            LookupEnumeration: 'INDUSTRY_CODE',
        }),
    ];
}

/** AIS message 24 header in both parts: message ID, repeat indicator, MMSI and part number. */
function aisMsg24Header(): CustomField[] {
    return [
        field(4, 'messageId', 'Message ID', 16, 6, 'LOOKUP', { LookupEnumeration: 'AIS_MESSAGE_ID' }),
        field(5, 'repeatIndicator', 'Repeat Indicator', 22, 2, 'LOOKUP', { LookupEnumeration: 'REPEAT_INDICATOR' }),
        field(6, 'userId', 'User ID', 24, 32, 'MMSI'),
        field(7, 'partNumber', 'Part Number', 56, 8, 'NUMBER', { Description: '0 = Part A, 1 = Part B' }),
    ];
}

export const RAYMARINE_PGNS: CustomPgn[] = [
    {
        PGN: 130934,
        Id: 'seatalkAisClassBStaticDataPartA',
        Description: 'Seatalk: AIS Class B static data (msg 24 Part A)',
        Explanation:
            'Sent by a Raymarine AIS transceiver for every Class B vessel in range, besides the standard PGN 129809 with the same data.',
        Priority: 7,
        Type: 'Fast',
        Complete: false,
        FieldCount: 8,
        Length: 28,
        TransmissionIrregular: true,
        Fields: [...raymarineHeader(), ...aisMsg24Header(), field(8, 'name', 'Name', 64, 160, 'STRING_FIX')],
    },
    {
        PGN: 130935,
        Id: 'seatalkAisClassBStaticDataPartB',
        Description: 'Seatalk: AIS Class B static data (msg 24 Part B)',
        Explanation:
            'Sent by a Raymarine AIS transceiver for every Class B vessel in range, besides the standard PGN 129810 with the same data.',
        Priority: 7,
        Type: 'Fast',
        Complete: false,
        FieldCount: 16,
        Length: 28,
        TransmissionIrregular: true,
        Fields: [
            ...raymarineHeader(),
            ...aisMsg24Header(),
            field(8, 'typeOfShip', 'Type of ship', 64, 8, 'LOOKUP', { LookupEnumeration: 'SHIP_TYPE' }),
            field(9, 'vendorId', 'Vendor ID', 72, 56, 'STRING_FIX'),
            field(10, 'callsign', 'Callsign', 128, 56, 'STRING_FIX'),
            // The four dimensions as in AIS message 24: D, C, B, A from the lowest bit on.
            field(11, 'positionReferenceFromStarboard', 'Position reference from Starboard', 184, 6, 'NUMBER', {
                Unit: 'm',
            }),
            field(12, 'positionReferenceFromPort', 'Position reference from Port', 190, 6, 'NUMBER', { Unit: 'm' }),
            field(13, 'positionReferenceFromStern', 'Position reference from Stern', 196, 9, 'NUMBER', { Unit: 'm' }),
            field(14, 'positionReferenceFromBow', 'Position reference from Bow', 205, 9, 'NUMBER', { Unit: 'm' }),
            field(15, 'reserved15', 'Reserved', 214, 2, 'RESERVED'),
            field(16, 'reserved16', 'Reserved', 216, 8, 'RESERVED'),
        ],
    },
    {
        PGN: 65396,
        Id: 'seatalkAisTransmitterStatus',
        Description: 'Seatalk: AIS Transmitter Status',
        Explanation:
            'Named "AIS Transmitter Status" in the PGN list of Raymarine. Sent every 3 s by the AIS transceiver; the meaning of the bytes is not known yet.',
        Priority: 7,
        Type: 'Single',
        Complete: false,
        FieldCount: 6,
        Length: 8,
        // canboatjs reads a BINARY field of more than 32 bits wrongly, so the rest is split in two.
        Fields: [
            ...raymarineHeader(),
            field(4, 'status', 'Status', 16, 8, 'BINARY'),
            field(5, 'unknown5', 'Unknown', 24, 16, 'BINARY'),
            field(6, 'unknown6', 'Unknown', 40, 24, 'BINARY'),
        ],
    },
];

/**
 * PGNs that are decoded (no warning, available to SignalK) but get no states: the AIS data is the
 * same as in 129809/129810, which already end up in the AIS objects, and the meaning of the
 * transmitter status is not known yet.
 */
export const PGNS_WITHOUT_STATES: ReadonlySet<number> = new Set(RAYMARINE_PGNS.map(p => p.PGN));

let registered = false;

/** Make the definitions known to canboatjs (once; the registry is global for all parsers). */
export function registerRaymarinePgns(): void {
    if (!registered) {
        registered = true;
        addCustomPgns({ PGNs: RAYMARINE_PGNS }, 'iobroker.nmea');
    }
}
