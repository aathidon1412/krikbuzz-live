import { describe, expect, it } from 'vitest';
import { computeOvers, computeRunRate, computeScorecard, type BallRecord } from '../server/src/lib/scorecard.js';
import { getBucketForRuns, scorePrediction } from '../server/src/lib/predictions.js';

describe('scorecard math', () => {
  it('handles empty balls safely with zero run rate', () => {
    const s = computeScorecard([]);
    expect(s.totalRuns).toBe(0);
    expect(s.wickets).toBe(0);
    expect(s.legalBalls).toBe(0);
    expect(s.overs).toBe('0.0');
    expect(s.runRate).toBe(0);
    expect(s.lastSix).toEqual([]);
  });

  it('adds runs for wides and no-balls without incrementing legal balls or overs', () => {
    const balls: BallRecord[] = [
      { seq: 1, innings: 1, over_num: 1, ball_in_over: 1, is_legal: true, runs_scored: 4, extras_type: null, is_wicket: false },
      { seq: 2, innings: 1, over_num: 1, ball_in_over: 2, is_legal: false, runs_scored: 1, extras_type: 'WD', is_wicket: false },
      { seq: 3, innings: 1, over_num: 1, ball_in_over: 2, is_legal: false, runs_scored: 1, extras_type: 'NB', is_wicket: false },
      { seq: 4, innings: 1, over_num: 1, ball_in_over: 2, is_legal: true, runs_scored: 0, extras_type: null, is_wicket: true },
      { seq: 5, innings: 1, over_num: 1, ball_in_over: 3, is_legal: true, runs_scored: 6, extras_type: null, is_wicket: false },
    ];
    const s = computeScorecard(balls);
    expect(s.totalRuns).toBe(12);
    expect(s.wickets).toBe(1);
    expect(s.legalBalls).toBe(3);
    expect(s.overs).toBe('0.3');
    expect(s.runRate).toBe(24);
    expect(s.lastSix).toEqual(['4', 'WD', 'NB', 'W', '6']);
  });

  it('computes overs and run rate accurately', () => {
    expect(computeOvers(0)).toBe('0.0');
    expect(computeOvers(6)).toBe('1.0');
    expect(computeOvers(14)).toBe('2.2');
    expect(computeRunRate(15, 0)).toBe(0);
    expect(computeRunRate(18, 12)).toBe(9);
  });
});

describe('prediction scoring', () => {
  it('maps runs to buckets correctly', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');
  });

  it('awards 10 exact, 3 adjacent, 0 non-adjacent', () => {
    expect(scorePrediction('0-5', 3)).toBe(10);
    expect(scorePrediction('0-5', 8)).toBe(3);
    expect(scorePrediction('0-5', 14)).toBe(0);

    expect(scorePrediction('6-10', 7)).toBe(10);
    expect(scorePrediction('6-10', 2)).toBe(3);
    expect(scorePrediction('6-10', 12)).toBe(3);

    expect(scorePrediction('11+', 15)).toBe(10);
    expect(scorePrediction('11+', 9)).toBe(3);
    expect(scorePrediction('11+', 4)).toBe(0);
  });
});
