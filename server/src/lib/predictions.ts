export type PredictionBucket = '0-5' | '6-10' | '11+';

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

export function getBucketForRuns(runsInOver: number): PredictionBucket {
  if (runsInOver <= 5) return '0-5';
  if (runsInOver <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRunsInOver: number): number {
  const actual = getBucketForRuns(actualRunsInOver);
  const diff = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actual]);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}
