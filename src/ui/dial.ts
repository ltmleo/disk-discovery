/**
 * Turntable dial math (ui/rating.ts): the record turns twice from 0 to 10, so each half point
 * is 36° of rotation — wide enough to hit precisely with a thumb, short enough not to tire.
 */
export const DEG_PER_POINT = 72;
export const MAX_ANGLE = 10 * DEG_PER_POINT;

/** Shortest signed turn from angle `a` to `b`, in degrees, within (-180, 180]. */
export function angleDelta(a: number, b: number): number {
  const d = (((b - a) % 360) + 540) % 360 - 180;
  return d === -180 ? 180 : d;
}

/** Record angle → score in half points (the angle is clamped to the two turns). */
export function scoreAt(angle: number): number {
  const a = Math.min(MAX_ANGLE, Math.max(0, angle));
  return Math.round((a / DEG_PER_POINT) * 2) / 2;
}

export const angleOf = (score: number): number => score * DEG_PER_POINT;

/** Pointer position → compass angle around the centre (0° = up, clockwise positive). */
export function pointerAngle(cx: number, cy: number, x: number, y: number): number {
  return (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
}
