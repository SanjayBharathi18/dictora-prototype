/**
 * The clock in the phone's status bar (shown on a laptop, where the page sits in a phone; a real phone hides it):
 * the time now, written as the patient app's status bar writes it ("9:41").
 */
export function tickClock(el: HTMLElement): void {
  const tick = () => {
    const now = new Date();
    el.textContent = `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
  };
  tick();
  window.setInterval(tick, 20_000);
}
