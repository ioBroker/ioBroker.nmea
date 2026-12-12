import net from 'node:net';
import dgram from 'node:dgram';
import { Ydwg02, FromPgn } from '@canboat/canboatjs';
import { actisenseToYdgwRawFormat, pgnToYdgwRawFormat } from '@canboat/canboatjs/dist/toPgn';
import type { PGN } from '@canboat/ts-pgns';

import { type NmeaConfig, type PGNMessage, type WritePgnData } from '../types';
import { GenericDriver } from './genericDriver';
import { describeUnknownFrame, payloadFromYdRaw } from './unknownPgn';
import { registerUsedResource } from './usedResources';

export default class YDWG extends GenericDriver {
    private socketTcp: net.Socket | null = null;
    private socketUdp: dgram.Socket | null = null;
    private readonly ipAddress: string;
    private readonly port: number;
    private readonly protocol: 'tcp' | 'udp';
    private parser: FromPgn | null = null;
    private reconnectTimeout: NodeJS.Timeout | null = null;
    private aliveInterval: NodeJS.Timeout | null = null;
    private lastMessageTime = 0;
    private tcpLineBuffer = '';

    /** True once the TCP socket is connected / the UDP socket is bound and ready to send. */
    private connected = false;

    /** Outbound lines waiting to be written, oldest first (also while the socket is not ready). */
    private outQueue: string[] = [];

    /** Runs while the pause after the last written line is not over yet. */
    private sendTimer: NodeJS.Timeout | null = null;

    private static readonly MAX_OUT_QUEUE = 100;

    /**
     * Pause between two lines written to the gateway. When the adapter wrote a burst of lines at
     * once, the gateway sometimes lost the start of a line and transmitted the frame with a cut-off
     * CAN ID: "FD0CC8 …" instead of "09FD0CC8 …", i.e. priority 0 and PGN 64780 instead of 130316,
     * reported back as "T" frames from the gateway's own address. One line at a time, each in its
     * own TCP segment (no Nagle), avoids that.
     */
    private static readonly SEND_GAP_MS = 10;

    /**
     * The line being parsed. canboatjs emits 'warning' synchronously from parseString(), so the
     * warning handler can read the payload bytes, which the warning itself does not contain.
     */
    private currentLine = '';

    private ydgw02: any;

    private readonly pgnErrors: Record<string, boolean>;

    constructor(adapter: ioBroker.Adapter, settings: NmeaConfig, onData: (event: PGN) => void) {
        super(adapter, settings, onData);
        this.ipAddress = settings.ydwgIp;
        this.port = parseInt(settings.ydwgPort as string, 10) || 1457;
        this.protocol = settings.ydwgProtocol || 'tcp';
        this.ydgw02 = null;
        this.pgnErrors = {};

        this.app.setProviderError = (id: string, msg: string) => {
            this.adapter.log.error(`YDGW: ${msg}`);
        };
    }

    reconnect(): void {
        this.connected = false;
        if (this.aliveInterval) {
            clearInterval(this.aliveInterval);
            this.aliveInterval = null;
        }
        if (this.reconnectTimeout) {
            clearTimeout(this.reconnectTimeout);
            this.reconnectTimeout = null;
        }
        this.reconnectTimeout = setTimeout(() => {
            this.reconnectTimeout = null;
            this.adapter.log.debug('Reconnecting to YDEN-0x...');
            this.startClient();
        }, 5000);
    }

    startClient(): void {
        if (this.protocol === 'udp') {
            this.socketUdp = dgram.createSocket('udp4');
            this.socketUdp.on('message', (msg: Buffer) => {
                if (!this.parser) {
                    // cannot happen
                    this.adapter.log.error(`YDGW: no parser available`);
                    return;
                }
                const text = msg.toString();
                try {
                    // YDEN-03 delivers N2K Frames, that could understood by canboatjs
                    this.currentLine = text;
                    const parsedMsg = this.parser.parseString(text);
                    if (parsedMsg) {
                        this.lastMessageTime = Date.now();
                        this.onData(parsedMsg);
                    }
                } catch (e: any) {
                    this.adapter.log.error(`Error by parsing: ${e?.message ?? e}`);
                }
            });
            this.socketUdp.on('error', err => {
                this.connected = false;
                this.adapter.log.error(`Socket-Error: ${err.message}`);
                this.reconnect();
            });
            this.socketUdp.bind(this.port, '0.0.0.0', () => {
                this.adapter.log.debug(`Listening for YDEN-0x UDP packets on ${this.ipAddress}:${this.port}`);
                void registerUsedResource(this.adapter, 'udpPort', { port: this.port, bind: '0.0.0.0' });
            });
            this.socketUdp.on('listening', () => {
                this.lastMessageTime = Date.now();
                this.connected = true;
                this.sendNext();
                this.socketUdp?.setBroadcast(true);
                const addr = this.socketUdp?.address();
                this.adapter.log.debug(`Listening for YDEN-0x UDP packets on ${addr?.address}:${addr?.port}`);
                this.aliveInterval = setInterval(() => {
                    if (this.lastMessageTime && Date.now() - this.lastMessageTime > 10000) {
                        this.adapter.log.warn('No UDP packets received from YDEN-0x for 10 seconds, reconnecting...');
                        this.reconnect();
                    }
                }, 10_000);
            });
        } else {
            this.tcpLineBuffer = '';
            this.socketTcp = net.createConnection({ host: this.ipAddress, port: this.port }, () => {
                this.adapter.log.debug(`Connected with YDEN-0x (${this.ipAddress}:${this.port})`);
                this.lastMessageTime = Date.now();
                this.connected = true;
                this.sendNext();
                this.aliveInterval = setInterval(() => {
                    if (this.lastMessageTime && Date.now() - this.lastMessageTime > 10000) {
                        this.adapter.log.warn('No TCP packets received from YDEN-0x for 10 seconds, reconnecting...');
                        this.reconnect();
                    }
                }, 10_000);
            });
            // Send every line as soon as it is written, in its own segment (see SEND_GAP_MS).
            this.socketTcp.setNoDelay(true);

            this.socketTcp.on('data', (chunk: Buffer) => {
                if (this.reconnectTimeout) {
                    clearTimeout(this.reconnectTimeout);
                    this.reconnectTimeout = null;
                }

                if (!this.parser) {
                    this.adapter.log.error(`YDGW: no parser available`);
                    return;
                }
                // YDEN frames are newline-terminated; a TCP read may deliver partial lines.
                this.tcpLineBuffer += chunk.toString('ascii');
                let newlineIdx: number;
                while ((newlineIdx = this.tcpLineBuffer.indexOf('\n')) >= 0) {
                    const line = this.tcpLineBuffer.slice(0, newlineIdx).replace(/\r$/, '');
                    this.tcpLineBuffer = this.tcpLineBuffer.slice(newlineIdx + 1);
                    if (!line) {
                        continue;
                    }
                    try {
                        this.currentLine = line;
                        const msg = this.parser.parseString(line);
                        if (msg) {
                            this.lastMessageTime = Date.now();
                            this.onData(msg);
                        }
                    } catch (e: any) {
                        this.adapter.log.error(`Error by parsing: ${e?.message ?? e}`);
                    }
                }
            });

            this.socketTcp.on('error', err => {
                this.connected = false;
                this.adapter.log.debug(`TCP Socket-Error: ${err.message}`);
                this.reconnect();
            });

            this.socketTcp.on('close', () => {
                this.connected = false;
            });
        }
    }

    start(): void {
        this.parser = new FromPgn({ includeRawData: true });

        this.parser.on('warning', (pgn: PGNMessage, warning: string) => {
            // Several devices may use the same proprietary PGN: report every sender once.
            const key = `${pgn.pgn}:${pgn.src}`;
            if (this.pgnErrors[key]) {
                return;
            }
            const data = warning.startsWith('no conversion found') ? payloadFromYdRaw(this.currentLine) : null;
            if (!data) {
                this.pgnErrors[key] = true;
                this.adapter.log.warn(`${pgn.pgn} ${warning}`);
                return;
            }
            const info = describeUnknownFrame(pgn.pgn, data);
            if (info.notFirstFrame) {
                // Wait for the first frame of the next message: only that one names the manufacturer.
                return;
            }
            this.pgnErrors[key] = true;
            const direction = pgn.direction === 'T' ? 'T = sent by the gateway' : pgn.direction;
            this.adapter.log.warn(
                `Unknown PGN ${pgn.pgn} from src ${pgn.src} (prio ${pgn.prio}, dst ${pgn.dst}, ${direction}): ${info.text}`,
            );
        });

        // canboatjs emits 'error' (not throw) when a frame cannot be parsed. Without a listener,
        // Node re-throws it as ERR_UNHANDLED_ERROR ("Unhandled error.") from inside parseString().
        // In the throw path the first arg is the raw line (with a timestamp), so we dedup on the
        // 8-hex CAN-ID token (stable per PGN+source) instead of the whole line to avoid log spam.
        this.parser.on('error', (pgn: PGNMessage | string, error: Error) => {
            const key = typeof pgn === 'string' ? (pgn.match(/\b[0-9A-Fa-f]{8}\b/)?.[0] ?? pgn) : String(pgn?.pgn);
            if (this.pgnErrors[key]) {
                return;
            }
            this.pgnErrors[key] = true;
            this.adapter.log.warn(`Cannot parse frame ${key}: ${error?.message ?? error}`);
        });

        this.app.setProviderStatus = (_id: string, msg: string) => {
            if (msg.startsWith('Connected to')) {
                this.adapter.log.debug('Connected to Yacht Devices Gateway');
            } else {
                this.adapter.log.debug(`YDGW: ${msg}`);
            }
        };

        this.ydgw02 = Ydwg02(
            {
                app: this.app,
                plainText: true,
                disableSetTransmitPGNs: true,
                outputOnly: false,
            },
            'not-usb',
        );

        this.startClient();
    }

    write(data: string | WritePgnData): void {
        // The frame may arrive either as an Actisense-format string (e.g. from AddressClaim's
        // encodeActisense) or as an already-parsed PGN object (e.g. from the simulation senders
        // sendTank/sendTemperature/…). Convert whichever we got into the YDGW-02 raw plain-text
        // format and write it straight to the gateway. We bypass canboatjs' Ydwg02 output path
        // because it gates sending on `sentAvailable`, which is only flipped when inbound data is
        // piped through that stream (we use our own FromPgn parser instead, so it never flips and
        // writes get silently dropped).
        let lines: string[];
        try {
            lines = typeof data === 'string' ? actisenseToYdgwRawFormat(data) : pgnToYdgwRawFormat(data);
        } catch (e: any) {
            this.adapter.log.error(`YDGW: cannot convert frame to YDGW raw: ${e?.message ?? e}`);
            return;
        }
        if (!lines?.length) {
            this.adapter.log.warn(`YDGW: encoder returned no lines for ${JSON.stringify(data)}`);
            return;
        }
        this.adapter.log.debug(`Sending to YDGW: ${lines.join(' | ')}`);
        for (const raw of lines) {
            this.enqueue(`${raw}\r\n`);
        }
        this.sendNext();
    }

    private isReady(): boolean {
        if (!this.connected) {
            return false;
        }
        return this.protocol === 'tcp' ? !!this.socketTcp && !this.socketTcp.destroyed : !!this.socketUdp;
    }

    /** Queue an outbound line (bounded: the oldest line is dropped when the queue is full). */
    private enqueue(payload: string): void {
        this.outQueue.push(payload);
        if (this.outQueue.length > YDWG.MAX_OUT_QUEUE) {
            this.outQueue.shift();
        }
        if (!this.isReady()) {
            this.adapter.log.debug('YDGW: socket not ready, queued outbound frame');
        }
    }

    /** Write the next queued line, then wait SEND_GAP_MS before the one after it. */
    private sendNext(): void {
        if (this.sendTimer || !this.isReady()) {
            return;
        }
        const payload = this.outQueue.shift();
        if (!payload) {
            return;
        }
        if (this.protocol === 'tcp') {
            this.socketTcp!.write(payload);
        } else {
            this.socketUdp!.send(payload, this.port, this.ipAddress);
        }
        // Also after the last queued line, so a line written right after it keeps the gap too.
        this.sendTimer = setTimeout(() => {
            this.sendTimer = null;
            this.sendNext();
        }, YDWG.SEND_GAP_MS);
    }

    stop(): void {
        this.connected = false;
        this.outQueue = [];
        if (this.sendTimer) {
            clearTimeout(this.sendTimer);
            this.sendTimer = null;
        }
        if (this.reconnectTimeout) {
            clearTimeout(this.reconnectTimeout);
            this.reconnectTimeout = null;
        }
        if (this.aliveInterval) {
            clearInterval(this.aliveInterval);
            this.aliveInterval = null;
        }
        if (this.socketTcp) {
            this.socketTcp.end();
            this.socketTcp = null;
        }
        if (this.socketUdp) {
            this.socketUdp.close();
            this.socketUdp = null;
        }
        this.ydgw02?.end();
        this.app?.removeAllListeners();
    }
}
