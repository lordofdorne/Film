import type { Grade } from "@film/templates";

import type { FilmProps } from "../props.js";

/** A picture's measured tones and warmth (see Levels in @film/pipeline). */
export type PictureLevels = { readonly low: number; readonly high: number; readonly warmth: number };

/** One linear transfer per channel, on 0..1 sRGB values: v' = slope·v + intercept. */
export type ChannelTransfer = { readonly slope: number; readonly intercept: number };

export type GradeTransfer = {
  readonly red: ChannelTransfer;
  readonly green: ChannelTransfer;
  readonly blue: ChannelTransfer;
};

/**
 * What we assume about a picture nobody measured: a typical phone take's
 * tones. Assets ingested before levels existed are graded against this, so
 * they still get the look, just not matched clip by clip.
 */
export const UNMEASURED: PictureLevels = { low: 40, high: 200, warmth: 15 };

/**
 * How much warmth (mean V − mean U) one unit of red/blue balance adds, for a
 * picture whose tones sit where the grade puts them. Derived from the
 * conversion (ΔV−ΔU ≈ 1.25 × mean luma per unit of balance, mean luma about
 * 95 after grading) and checked on a real daylight clip: a balance of 0.065
 * warmed it by 7.7, predicted 7.7.
 */
const WARMTH_PER_BALANCE = 119;

/** Limited-range luma code (16..235) to a 0..1 value as the browser decodes it. */
const toUnit = (code: number): number => (code - 16) / 219;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/**
 * The colour transfer that puts a picture where the grade wants it.
 *
 * The picture's darkest tenth (`low`) maps to the grade's `black` and its
 * brightest tenth (`high`) to `white`: a straight line through those two
 * points, its slope held within 1/maxStretch..maxStretch so a near-flat
 * picture is not stretched into noise and a contrasty one is not crushed.
 * When the slope is held, the line still passes through the midpoint of the
 * two targets, so the picture's middle lands where the reference's middle is.
 * Red and blue are then traded to move the picture's warmth part of the way
 * to the grade's: a lamplit room is left as it is, a daylight clip warmed.
 *
 * Pure: everything the film looks like is decided here and can be tested
 * without a browser.
 */
export const gradeTransfer = (levels: PictureLevels | undefined, grade: Grade): GradeTransfer => {
  const source = levels ?? UNMEASURED;
  const lo = toUnit(source.low);
  const hi = toUnit(source.high);
  const black = toUnit(grade.black);
  const white = toUnit(grade.white);

  const wanted = hi - lo > 1e-3 ? (white - black) / (hi - lo) : grade.maxStretch;
  const slope = clamp(wanted, 1 / grade.maxStretch, grade.maxStretch);
  const intercept = (black + white) / 2 - slope * ((lo + hi) / 2);

  // Warmth, moved part of the way to the target by trading red against blue.
  const shift = grade.warmth.strength * (grade.warmth.target - source.warmth);
  const balance = clamp(shift / WARMTH_PER_BALANCE, -grade.warmth.maxGain, grade.warmth.maxGain);

  const channel = (gain: number): ChannelTransfer => ({ slope: slope * gain, intercept: intercept * gain });
  return {
    red: channel(1 + balance),
    green: channel(1),
    blue: channel(1 - balance),
  };
};

/** The filter id a picture is drawn through. */
export const gradeFilterId = (assetId: string): string => `grade-${assetId.replace(/[^A-Za-z0-9_-]/g, "_")}`;

/**
 * One SVG filter per picture, defined once for the whole film.
 *
 * `color-interpolation-filters="sRGB"` keeps the arithmetic on the encoded
 * values, the scale the levels were measured on; the default (linearRGB)
 * would apply the line to light rather than to code values and miss every
 * target. Saturation first, then the per-channel line.
 */
export const GradeFilters = ({ props }: { readonly props: FilmProps }) => {
  const grade = props.styling.grade;
  if (grade === undefined) return null;
  const ids = Object.keys(props.assetSizes);
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
      <defs>
        {ids.map((id) => {
          const t = gradeTransfer(props.assetLevels?.[id], grade);
          return (
            <filter key={id} id={gradeFilterId(id)} colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1">
              <feColorMatrix type="saturate" values={String(grade.saturation)} />
              <feComponentTransfer>
                <feFuncR type="linear" slope={t.red.slope} intercept={t.red.intercept} />
                <feFuncG type="linear" slope={t.green.slope} intercept={t.green.intercept} />
                <feFuncB type="linear" slope={t.blue.slope} intercept={t.blue.intercept} />
              </feComponentTransfer>
            </filter>
          );
        })}
      </defs>
    </svg>
  );
};

/** The CSS that draws a picture through its grade, or nothing when the film has none. */
export const gradeStyle = (props: FilmProps, assetId: string): { filter?: string } =>
  props.styling.grade === undefined ? {} : { filter: `url(#${gradeFilterId(assetId)})` };

/**
 * Darker corners, drawn over a picture and under any text.
 *
 * A radial fall-off from a clear centre to `vignette` black at the corners.
 * Over the picture only: black cards and titles are already black.
 */
export const Vignette = ({ props }: { readonly props: FilmProps }) => {
  const strength = props.styling.grade?.vignette ?? 0;
  if (strength <= 0) return null;
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${String(strength)}) 100%)`,
      }}
    />
  );
};

/**
 * A pale glow around a photograph, like the soft white edge of an old studio
 * portrait: the reference film's treatment of its early photograph. Drawn in
 * place of the dark vignette.
 */
export const Glow = () => (
  <div
    aria-hidden
    style={{
      position: "absolute",
      inset: 0,
      pointerEvents: "none",
      background:
        "radial-gradient(ellipse 62% 70% at center, rgba(244,239,229,0) 55%, rgba(244,239,229,0.55) 80%, rgba(244,239,229,0.92) 100%)",
    }}
  />
);
