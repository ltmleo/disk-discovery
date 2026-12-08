import { describe, expect, it } from 'vitest';
import { MAX_ANGLE, angleDelta, angleOf, pointerAngle, scoreAt } from './dial';

describe('turntable dial', () => {
  it('takes the shortest way round, across the ±180° seam', () => {
    expect(angleDelta(170, -170)).toBe(20);
    expect(angleDelta(-170, 170)).toBe(-20);
    expect(angleDelta(10, 40)).toBe(30);
    expect(angleDelta(0, 180)).toBe(180);
  });

  it('maps two turns to 0–10 in half points and clamps', () => {
    expect(MAX_ANGLE).toBe(720);
    expect(scoreAt(0)).toBe(0);
    expect(scoreAt(17)).toBe(0);
    expect(scoreAt(19)).toBe(0.5);
    expect(scoreAt(360)).toBe(5);
    expect(scoreAt(9999)).toBe(10);
    expect(scoreAt(-50)).toBe(0);
    expect(scoreAt(angleOf(8.5))).toBe(8.5);
  });

  it('measures pointer angles clockwise from the top', () => {
    expect(pointerAngle(0, 0, 0, -10)).toBeCloseTo(0);
    expect(pointerAngle(0, 0, 10, 0)).toBeCloseTo(90);
    expect(pointerAngle(0, 0, -10, 0)).toBeCloseTo(-90);
  });
});
