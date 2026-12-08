type Poll = () => Promise<boolean | undefined>;

// One poll after each settled request. Pausing invalidates the pending result,
// so a response from a prior foreground session cannot restart the timer.
export function createNotificationPoll(poll: Poll, {
  interval = 10_000,
  backoffMax = 120_000,
} = {}) {
  let run = 0;
  let active = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function pause() {
    active = false;
    run++;
    clearTimeout(timer);
    timer = undefined;
  }

  async function check(current: number) {
    if (current !== run) return;
    let success: boolean | undefined;
    try {
      success = await poll();
    } catch {
      success = false;
    }
    if (current !== run) return;
    if (success === true) failures = 0;
    if (success === false) failures = Math.min(failures + 1, 16);
    schedule(current);
  }

  function schedule(current: number) {
    clearTimeout(timer);
    timer = setTimeout(() => { void check(current); }, Math.min(backoffMax, interval * 2 ** failures));
  }

  // Feed snapshots also arrive on manual refresh, app events, or after marking
  // items read. A successful snapshot supersedes any older retry without
  // issuing another request or allowing a paused poll to restart.
  function noteSuccess() {
    if (!active) return;
    failures = 0;
    schedule(++run);
  }

  function resume() {
    pause();
    active = true;
    failures = 0;
    void check(run);
  }

  return { pause, resume, noteSuccess };
}
