export function sum(values) {
  return values.reduce((acc, v) => acc + v, 0);
}

export function average(values) {
  if (values.length === 0) throw new Error('average of empty list');
  return sum(values) / values.length;
}

export function median(values) {
  if (values.length === 0) throw new Error('median of empty list');
  const sorted = [...values].sort();
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}
