import {readFileSync} from 'node:fs';
const load=name=>JSON.parse(readFileSync(new URL('./catalog/'+name+'.json',import.meta.url),'utf8'));
export const catalog = Object.freeze({scenarios:load('scenarios'),events:load('events'),rules:load('rules')});
export const STATUS = Object.freeze(['pass','fail','skip','not-implemented']);
export const RESOURCE_KEYS = Object.freeze(['hull','fuel','repair','medical']);
export const METRIC_SCHEMA = Object.freeze({
  activeGameMs:'ms', turns:'count', outcome:'victory|defeat|unfinished', defeatCause:'code',
  resourceGains:'units by resource',resourceSpent:'units by resource',deaths:'count',replacements:'count',
  gearAcquired:'count',gearLost:'count',events:'count by event ID',clues:'count by kind',
  cpuUserMicros:'µs',cpuSystemMicros:'µs',rssBytes:'B snapshot',heapBytes:'B snapshot',
  activeListeners:'count', activeTimers:'count',rtdbReadOps:'count',rtdbWriteOps:'count',
  rtdbUploadBytes:'B',rtdbDownloadBytes:'B',rtdbStoredBytes:'B',rtdbConnectionsPeak:'count'
});
/** Adapter.run({caseId, caseKind, seed, fixture, signal}) => {status, code?, trace?, telemetry?}.
 * Adapter.describe() => {id, source:'illustrative'|'engine', engineCommit?:sha}.
 * Trace is minimal diagnostics: resource rows, gear placements and terminal effects/projections.
 * No game state snapshots, user IDs, transcripts, or firebase URLs in exports.
 * Strategy.choose({legalIntents, publicObservation, rng}) => opaque legal action or null.
 * Strategies do not override RNG results and cannot request private state.
 */
