// The worker owns the integrator. These display frames contain physical values
// in the original double precision and never become new initial conditions.
export class SphTimeline {
  constructor(capacity = 160) {
    this.capacity = capacity;
    this.frames = [];
  }

  record(snapshot, pinnedTime) {
    const frames = this.frames;
    if (frames.length && snapshot.time_myr <= frames.at(-1).time_myr) return;
    const { position_pc, velocity_km_s, ...fields } = snapshot;
    const vectors = new Float64Array(position_pc.length * 6);
    for (let i = 0; i < position_pc.length; i++) {
      vectors.set(position_pc[i], i * 6);
      vectors.set(velocity_km_s[i], i * 6 + 3);
    }
    frames.push({ ...fields, vectors });
    if (frames.length <= this.capacity) return;

    // Remove the frame that leaves the smallest time gap. Keep the first,
    // latest and inspected states, and prefer retaining both sides of bursts.
    let remove = -1, bestGap = Infinity, bestAtBurst = true;
    for (let i = 1; i < frames.length - 1; i++) {
      if (frames[i].time_myr === pinnedTime) continue;
      const before = frames[i - 1], after = frames[i + 1];
      const atBurst = before.events !== after.events;
      const gap = after.time_myr - before.time_myr;
      if ((bestAtBurst && !atBurst) || (atBurst === bestAtBurst && gap < bestGap)) {
        remove = i; bestGap = gap; bestAtBurst = atBurst;
      }
    }
    frames.splice(remove, 1);
  }

  nearest(time) {
    const frames = this.frames;
    let left = 0, right = frames.length - 1;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (frames[middle].time_myr < time) left = middle + 1;
      else right = middle;
    }
    if (left > 0 && time - frames[left - 1].time_myr <= frames[left].time_myr - time) return left - 1;
    return left;
  }

  frameAt(index) {
    const { vectors, ...fields } = this.frames[index];
    const position_pc = [], velocity_km_s = [];
    for (let i = 0; i < vectors.length; i += 6) {
      position_pc.push([vectors[i], vectors[i + 1], vectors[i + 2]]);
      velocity_km_s.push([vectors[i + 3], vectors[i + 4], vectors[i + 5]]);
    }
    return { ...fields, position_pc, velocity_km_s };
  }
}
