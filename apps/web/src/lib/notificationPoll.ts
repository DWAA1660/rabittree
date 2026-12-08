type Poll = () => Promise<boolean | undefined>;

// One poll after each settled request. Pausing invalidates the pending result,
// so a response from a prior foreground session cannot restart the timer.
export function createNotificationPoll(poll: Poll, {
  interval = 10_000,
  backoffMax = 120_000,
} = {}) {
  let run = 0;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function pause() {
    run++;
    clearTimeout(timer);
    timer = undefined;
  }

  async function check(current: number) {
    let success: boolean | undefined;
    try {
      success = await poll();
    } catch {
      success = false;
    }
    if (current !== run) return;
    if (success === true) failures = 0;
    if (success === false) failures = Math.min(failures + 1, 16);
    timer = setTimeout(() => { void check(current); }, Math.min(backoffMax, interval * 2 ** failures));
  }

  function resume() {
    pause();
    failures = 0;
    void check(run);
  }

  return { pause, resume };
}
