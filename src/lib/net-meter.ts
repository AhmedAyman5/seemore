// How fast is this visitor's connection, really? (the pour's frames, scene 2)
//
// Decides once between two frame plans:
//   full  every frame (fast connections)
//   lite  every 2nd frame (plus each set's last), blended in between — about
//         half the bytes, for slow connections and Save-Data
//
// Hints first: Save-Data, or an effectiveType of 3g or slower, means lite at
// once. Otherwise the decision waits for real samples: Resource Timing of the
// frames themselves, counting only the time bytes were actually flowing
// (responseStart → responseEnd, overlapping transfers merged). Latency and idle
// gaps between low-priority fetches do not count, so a fast link that is being
// sipped at in idle time still measures as fast.

export type FramePlan = "full" | "lite";

/** below this the full set (~3.8 MB) would take > ~12 s: lite. Slow 4G ≈ 180 KB/s, Fast 4G ≈ 1 MB/s */
const LITE_BELOW_BYTES_PER_S = 320 * 1024;
/** enough evidence to decide on */
const MIN_SAMPLES = 4;
const MIN_BYTES = 96 * 1024;

type NetworkInformationLike = { saveData?: boolean; effectiveType?: string };

export class NetMeter {
  /** the decision, once made */
  plan: FramePlan | null = null;
  reason = "";
  /** measured link throughput in bytes per second (NaN until measured) */
  bytesPerSecond = Number.NaN;

  private readonly prefix: string;
  private readonly spans: [number, number][] = [];
  private bytes = 0;
  private samples = 0;
  private cached = 0;
  private observer: PerformanceObserver | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(urlPrefix: string) {
    this.prefix = new URL(urlPrefix, window.location.href).href;
    const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    if (connection?.saveData) this.decide("lite", "save-data");
    else if (connection?.effectiveType && /^(slow-2g|2g|3g)$/.test(connection.effectiveType)) {
      this.decide("lite", `effectiveType ${connection.effectiveType}`);
    }
    if (typeof PerformanceObserver === "undefined") return;
    try {
      this.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as PerformanceResourceTiming[]) this.add(entry);
      });
      this.observer.observe({ type: "resource", buffered: true });
    } catch {
      this.observer = null;
    }
  }

  /** run when the plan is decided (at once if it already is) */
  onDecide(listener: () => void): () => void {
    if (this.plan) listener();
    else this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Decide now with whatever was measured (the frames that differ between the
   * plans are next in line). No usable sample at all: full — the frames
   * arrived without a measurable transfer (memory or disk cache).
   */
  settle(): FramePlan {
    if (this.plan) return this.plan;
    if (this.samples > 0) this.decideFromSamples();
    else this.decide("full", "no transfer to measure (cached)");
    return this.plan!;
  }

  dispose(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.listeners.clear();
  }

  private add(entry: PerformanceResourceTiming): void {
    if (!entry.name.startsWith(this.prefix)) return;
    // served from a cache: nothing travelled, so it says nothing about the link
    if (entry.transferSize === 0 && entry.decodedBodySize > 0) {
      this.cached++;
      if (!this.plan && this.cached >= MIN_SAMPLES) this.decide("full", "cached");
      return;
    }
    const start = entry.responseStart;
    const end = entry.responseEnd;
    const size = entry.encodedBodySize || entry.transferSize;
    if (!(end > start) || !size) return;
    this.samples++;
    this.bytes += size;
    this.spans.push([start, end]);
    this.bytesPerSecond = this.bytes / (this.busyMs() / 1000);
    if (!this.plan && this.samples >= MIN_SAMPLES && this.bytes >= MIN_BYTES) this.decideFromSamples();
  }

  /** total time with at least one response body flowing (overlaps merged) */
  private busyMs(): number {
    const spans = [...this.spans].sort((a, b) => a[0] - b[0]);
    let total = 0;
    let [s, e] = spans[0];
    for (let i = 1; i < spans.length; i++) {
      const [a, b] = spans[i];
      if (a > e) {
        total += e - s;
        s = a;
        e = b;
      } else if (b > e) e = b;
    }
    return Math.max(1, total + (e - s));
  }

  private decideFromSamples(): void {
    const kbps = Math.round(this.bytesPerSecond / 1024);
    if (this.bytesPerSecond < LITE_BELOW_BYTES_PER_S) this.decide("lite", `measured ${kbps} KB/s`);
    else this.decide("full", `measured ${kbps} KB/s`);
  }

  private decide(plan: FramePlan, reason: string): void {
    if (this.plan) return;
    this.plan = plan;
    this.reason = reason;
    for (const listener of this.listeners) listener();
    this.listeners.clear();
  }
}
