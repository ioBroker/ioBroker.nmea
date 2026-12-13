/**
 * Which foreign states the instance uses - the answer to the message `getStateUsages`, which admin sends to every
 * instance with `common.supportedMessages.stateUsages`. admin shows it in the object browser (tab "Usage", markers in
 * the tree) and warns with it before an object is deleted.
 *
 * The state IDs come from the settings of the instance (`native`), which do not change while it runs: a change of the
 * settings restarts the adapter. So the list is built once per language.
 */
import type { NmeaConfig } from '../types';

// The contract of js-controller (`StateUsagesRequest`, `StateUsagesAnswer`, `StateUsage` in objects.d.ts). The
// published @iobroker/types may not have it yet, so it is repeated here.

/** read: the value is read or shown, write: it is written or controlled, trigger: its change starts something */
export type StateUsageAccess = 'read' | 'write' | 'trigger';

/** The request of admin */
export interface StateUsagesRequest {
    /** Only the usages of these IDs. Without it: all usages */
    ids?: string[];
    /** Language of the texts in `StateUsage.where` */
    lang?: ioBroker.Languages;
}

/** The answer to `getStateUsages` */
export interface StateUsagesAnswer {
    version: 1;
    usages: StateUsage[];
    error?: string;
}

/** One usage of a state: one entry per ID and place */
export interface StateUsage {
    /** ID of the state or object, or a pattern if `pattern` is set */
    id: string;
    /** `*` wildcard (like subscribeForeignStates) or a regular expression as `/.../flags` */
    pattern?: boolean;
    access?: StateUsageAccess[];
    /** The place, coarse to fine, in the requested language, e.g. `['Anchor', 'Chain length state']` */
    where: string[];
    /** The object that holds the usage: the instance object, the settings are in its `native` */
    objectId?: string;
    /** Starting with `#`: a route inside admin; otherwise a URL */
    link?: string;
    /** false if the usage is not active now (e.g. the simulation is switched off) */
    active?: boolean;
    /** Only seen at runtime */
    runtime?: boolean;
}

const WORDS = {
    Simulation: {
        en: 'Simulation',
        de: 'Simulation',
        ru: 'Имитация',
        pt: 'Simulação',
        nl: 'Simulatie',
        fr: 'Simulation',
        it: 'Simulazione',
        es: 'Simulación',
        pl: 'Symulacja',
        uk: 'Імітація',
        'zh-cn': '模拟',
    },
    'Source %s': {
        en: 'Source %s',
        de: 'Quelle %s',
        ru: 'Источник %s',
        pt: 'Fonte %s',
        nl: 'Bron %s',
        fr: 'Source %s',
        it: 'Sorgente %s',
        es: 'Fuente %s',
        pl: 'Źródło %s',
        uk: 'Джерело %s',
        'zh-cn': '数据源 %s',
    },
    Anchor: {
        en: 'Anchor',
        de: 'Anker',
        ru: 'Якорь',
        pt: 'Âncora',
        nl: 'Anker',
        fr: 'Ancre',
        it: 'Ancora',
        es: 'Ancla',
        pl: 'Kotwica',
        uk: 'Якір',
        'zh-cn': '锚',
    },
    'Auxiliary position state': {
        en: 'Auxiliary position state',
        de: 'State der Hilfsposition',
        ru: 'Состояние вспомогательной позиции',
        pt: 'Estado da posição auxiliar',
        nl: 'Status van de hulppositie',
        fr: 'État de la position auxiliaire',
        it: 'Stato della posizione ausiliaria',
        es: 'Estado de la posición auxiliar',
        pl: 'Stan pozycji pomocniczej',
        uk: 'Стан допоміжної позиції',
        'zh-cn': '辅助位置状态',
    },
    'Chain length state': {
        en: 'Chain length state',
        de: 'State der Kettenlänge',
        ru: 'Состояние длины цепи',
        pt: 'Estado do comprimento da corrente',
        nl: 'Status van de kettinglengte',
        fr: 'État de la longueur de chaîne',
        it: 'Stato della lunghezza della catena',
        es: 'Estado de la longitud de la cadena',
        pl: 'Stan długości łańcucha',
        uk: 'Стан довжини ланцюга',
        'zh-cn': '锚链长度状态',
    },
} satisfies Record<string, ioBroker.Translated>;

/**
 * Translates one of the fixed words; English if the language is unknown
 *
 * @param word the key in WORDS
 * @param lang the language
 * @param arg replaces `%s`
 */
function translate(word: keyof typeof WORDS, lang: ioBroker.Languages | undefined, arg?: string): string {
    const words: ioBroker.Translated = WORDS[word];
    const text = (lang && words[lang]) || words.en;
    return arg === undefined ? text : text.replace('%s', arg);
}

/** What `collectStateUsages` needs */
export interface CollectOptions {
    /** The settings of the instance */
    config: Partial<NmeaConfig>;
    /** The namespace of the instance, e.g. `nmea.0` */
    namespace: string;
    lang?: ioBroker.Languages;
}

/**
 * Lists every foreign state the settings name, in the language of the request:
 * - the sources of the simulation (`simulate[].oid`): read, and sent to the bus every second as temperature,
 *   humidity, pressure or tank level; not active while the simulation is switched off
 * - the auxiliary position of the anchor alarm (`auxPosition`): read, and every change is checked against the alarm
 *   radius (trigger)
 * - the chain length of the anchor tracker (`chainLength`): read, its change records the drop and the bottom position
 *   (trigger), and it is set to 0 when the boat moves faster than 1 kn with the chain out (write)
 *
 * Every link opens the settings of the instance.
 *
 * @param options the settings and the language
 */
export function collectStateUsages(options: CollectOptions): StateUsage[] {
    const { config, namespace, lang } = options;
    const objectId = `system.adapter.${namespace}`;
    const link = `#tab-instances/config/${objectId}`;
    const usages: StateUsage[] = [];
    const add = (id: unknown, access: StateUsageAccess[], where: string[], active?: boolean): void => {
        if (typeof id === 'string' && id.trim()) {
            const usage: StateUsage = { id: id.trim(), access, where, objectId, link };
            if (active === false) {
                usage.active = false;
            }
            usages.push(usage);
        }
    };

    const simulate = Array.isArray(config.simulate) ? config.simulate : [];
    simulate.forEach((sim, i) => {
        if (!sim || typeof sim !== 'object') {
            return;
        }
        // like sendEnvironment(): the row "2 (Outside Temperature)"
        const kind = typeof sim.subType === 'string' && sim.subType ? sim.subType : sim.type;
        const name = typeof kind === 'string' && kind ? `${i + 1} (${kind})` : String(i + 1);
        add(
            sim.oid,
            ['read'],
            [translate('Simulation', lang), translate('Source %s', lang, name)],
            !!config.simulationEnabled,
        );
    });

    add(
        config.auxPosition,
        ['read', 'trigger'],
        [translate('Anchor', lang), translate('Auxiliary position state', lang)],
    );
    add(
        config.chainLength,
        ['read', 'write', 'trigger'],
        [translate('Anchor', lang), translate('Chain length state', lang)],
    );
    return usages;
}

/**
 * Keeps only the usages of the requested IDs
 *
 * @param usages the usages
 * @param ids the requested IDs; empty or missing: all
 */
export function filterStateUsages(usages: StateUsage[], ids?: string[]): StateUsage[] {
    if (!ids?.length) {
        return usages;
    }
    const wanted = new Set(ids);
    return usages.filter(usage => wanted.has(usage.id));
}

/**
 * The answer to `getStateUsages`
 *
 * @param request `{ids?, lang?}` as admin sends it, not trusted
 * @param usagesOf the usages in a language, see {@link StateUsageCache}
 */
export function answerStateUsages(
    request: unknown,
    usagesOf: (lang: ioBroker.Languages) => StateUsage[],
): StateUsagesAnswer {
    const { ids, lang } = (request && typeof request === 'object' ? request : {}) as Record<string, unknown>;
    try {
        const usages = usagesOf(typeof lang === 'string' && lang ? (lang as ioBroker.Languages) : 'en');
        return {
            version: 1,
            usages: filterStateUsages(
                usages,
                Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && !!id) : undefined,
            ),
        };
    } catch (e) {
        return { version: 1, usages: [], error: e instanceof Error ? e.message : String(e) };
    }
}

/** The usages of each language, built once: the settings do not change while the instance runs */
export class StateUsageCache {
    private readonly byLang = new Map<string, StateUsage[]>();

    /**
     * @param config the settings of the instance
     * @param namespace the namespace of the instance, e.g. `nmea.0`
     */
    constructor(
        private readonly config: Partial<NmeaConfig>,
        private readonly namespace: string,
    ) {}

    /**
     * The usages in a language
     *
     * @param lang the language of the places
     */
    get(lang: ioBroker.Languages): StateUsage[] {
        let usages = this.byLang.get(lang);
        if (!usages) {
            usages = collectStateUsages({ config: this.config, namespace: this.namespace, lang });
            this.byLang.set(lang, usages);
        }
        return usages;
    }
}
