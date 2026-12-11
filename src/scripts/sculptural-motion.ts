export const LIGHT_CYCLE_SECONDS = 18;

export function lightPose(seconds: number) {
  const phase = seconds / LIGHT_CYCLE_SECONDS * Math.PI * 2;
  return {
    x: -3.8 + Math.sin(phase) * 5.8,
    y: 7.8 + Math.sin(phase + 0.65) * 0.6,
    z: 5.2 + Math.cos(phase) * 1.4,
    reflectionAngle: Math.sin(phase) * 0.28 - 0.15,
  };
}

export function shouldAnimate(state: { reduced: boolean; saveData: boolean; paused: boolean; inView: boolean; pageActive: boolean; hidden: boolean; disposed: boolean }) {
  return !state.reduced && !state.saveData && !state.paused && state.inView && state.pageActive && !state.hidden && !state.disposed;
}
