// Pure compare/format logic for the quality ratchet. No fs, no spawning: tests import this.
// Every metric is a whole number and lower is better.

export type Metrics = {
  /** Lint/type suppression comments in src/ and tests/. */
  suppressions: number;
  /** Duplicated lines in src/ as basis points (100 = 1%). */
  duplication: number;
  /** Functions over the Biome cognitive-complexity limit. */
  complexity: number;
};

/** "file:line" strings per metric, worst first. */
export type Offenders = Record<keyof Metrics, string[]>;

export const BASELINE_FILE = 'scripts/quality-baseline.json';
export const METRIC_KEYS: (keyof Metrics)[] = ['suppressions', 'duplication', 'complexity'];

const WORSE_ADVICE: Record<keyof Metrics, string> = {
  suppressions: 'To fix it: fix the cause instead of suppressing.',
  duplication:
    'To fix it: extract a helper, or move repeated data to `src/content`, so the copy-pasted code goes away.',
  complexity: 'To fix it: extract a helper from the long function so each part stays simple.',
};

const UNITS: Record<keyof Metrics, string> = {
  suppressions: 'lint or type suppressions',
  duplication: 'basis points of duplicated lines',
  complexity: 'functions over the complexity limit',
};

export function compare(
  baseline: Metrics,
  current: Metrics,
  offenders: Offenders,
): { ok: boolean; messages: string[] } {
  const messages: string[] = [];
  for (const key of METRIC_KEYS) {
    const was = baseline[key];
    const now = current[key];
    if (now > was) {
      // Suppressions are unordered (the new one could be anywhere), so show them all.
      const where = offenders[key].slice(0, key === 'suppressions' ? 40 : 5);
      const list = where.length > 0 ? ` Offenders: ${where.join(', ')}.` : '';
      messages.push(
        `quality: ${key} went up from ${was} to ${now} (${UNITS[key]}).${list} ${WORSE_ADVICE[key]}`,
      );
    } else if (now < was) {
      messages.push(
        `quality: ${key} improved from ${was} to ${now} (${UNITS[key]}). Keep the gain: lower \`${BASELINE_FILE}\` to ${now} for ${key}.`,
      );
    }
  }
  return { ok: messages.length === 0, messages };
}

/** Files Biome lints, so a suppression comment in any of them counts. */
export function isSuppressionSource(name: string): boolean {
  return /\.(ts|tsx|js|jsx|mjs|cjs|css|json|jsonc)$/.test(name);
}

type BiomeDiagnostic = {
  category?: string;
  message?: string;
  description?: string;
  location: { path: string; start: { line: number } };
};

/** Complexity offenders from a parsed Biome JSON report, highest score first. The score is in
 * `message` (Biome's JSON reporter); `description` is checked too in case another version moves it. */
export function parseComplexity(report: { diagnostics: BiomeDiagnostic[] }): string[] {
  const hits: { score: number; at: string }[] = [];
  for (const d of report.diagnostics) {
    if (d.category !== 'lint/complexity/noExcessiveCognitiveComplexity') continue;
    const text = `${d.message ?? ''} ${d.description ?? ''}`;
    const score = Number(/complexity of (\d+)/.exec(text)?.[1] ?? 0);
    hits.push({ score, at: `${d.location.path}:${d.location.start.line} (score ${score})` });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.map((h) => h.at);
}
