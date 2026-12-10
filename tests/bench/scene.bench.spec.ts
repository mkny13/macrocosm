import { expect, test } from '@playwright/test';

interface BenchResult {
  done: boolean;
  kind: 'webgl' | '2d';
  staticCount: number;
  movingCount: number;
  frames: number;
  medianMs: number;
  p95Ms: number;
  meanMs: number;
  drawMedianMs: number;
  drawP95Ms: number;
  glRenderer: string;
  width: number;
  height: number;
  dpr: number;
}

const SCENARIOS = [
  { label: 'camp (200 static, 30 moving)', n: 200, m: 30 },
  { label: '10x (2000 static, 300 moving)', n: 2000, m: 300 },
] as const;

const RENDERERS = ['webgl', '2d'] as const;

test.describe('Scene sprite renderer phone bench (390x844 @3x, 4x CPU throttle)', () => {
  for (const scenario of SCENARIOS) {
    for (const renderer of RENDERERS) {
      test(`${scenario.label} — ${renderer}`, async ({ page }) => {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

        const url = `/prototypes/art/bench/index.html?renderer=${renderer}&n=${scenario.n}&m=${scenario.m}&frames=300`;
        await page.goto(url);

        await page.waitForFunction(
          () => Boolean((window as unknown as { __bench?: BenchResult }).__bench?.done),
          undefined,
          { timeout: 90_000 },
        );

        const result = await page.evaluate(
          () => (window as unknown as { __bench: BenchResult }).__bench,
        );

        console.log(
          `[bench] ${scenario.label} | requested=${renderer} actual=${result.kind} | ` +
            `median=${result.medianMs}ms p95=${result.p95Ms}ms mean=${result.meanMs}ms | ` +
            `drawFrame median=${result.drawMedianMs}ms p95=${result.drawP95Ms}ms | ` +
            `gl="${result.glRenderer}" (${result.width}x${result.height} dpr=${result.dpr})`,
        );

        expect(result.done).toBe(true);
        expect(result.frames).toBe(300);
        expect(result.staticCount).toBe(scenario.n);
        expect(result.movingCount).toBe(scenario.m);
        expect(result.medianMs).toBeGreaterThan(0);
        expect(result.p95Ms).toBeGreaterThan(0);
        if (renderer === '2d') {
          expect(result.kind).toBe('2d');
        }
      });
    }
  }
});
