import type { ChallengeResult } from './challenge';

export function createFlightResultDialog(panel: HTMLElement, homeHref: string, retryFlight: () => void,
  challenge?: { context: string; href: string; continueFree: () => void }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'flight-dialog flight-result';
  dialog.setAttribute('aria-labelledby', 'flight-result-title');
  dialog.innerHTML = `
    <p class="flight-dialog-context"></p>
    <h2 id="flight-result-title"></h2>
    <p class="flight-score" hidden></p>
    <dl class="flight-score-parts"></dl>
    <p class="flight-score-feedback"></p>
    <div class="flight-dialog-actions">
      <button id="result-retry" type="button" autofocus>再试一次</button>
      <button id="result-free" type="button" hidden>继续自由飞行</button>
      <a id="result-change">返回主菜单</a>
    </div>`;
  const context = dialog.querySelector<HTMLElement>('.flight-dialog-context')!;
  const heading = dialog.querySelector('h2')!;
  const score = dialog.querySelector<HTMLElement>('.flight-score')!;
  const parts = dialog.querySelector('dl')!;
  const feedback = dialog.querySelector<HTMLElement>('.flight-score-feedback')!;
  const retry = dialog.querySelector<HTMLButtonElement>('#result-retry')!;
  const free = dialog.querySelector<HTMLButtonElement>('#result-free')!;
  const change = dialog.querySelector<HTMLAnchorElement>('#result-change')!;
  retry.addEventListener('click', () => { dialog.close(); retryFlight(); });
  free.addEventListener('click', () => { dialog.close(); challenge?.continueFree(); });
  dialog.addEventListener('cancel', event => event.preventDefault());
  panel.append(dialog);

  return (result: ChallengeResult, personalBest = false, inChallenge = false) => {
    const completed = 'score' in result;
    context.textContent = inChallenge && challenge ? challenge.context : '自由飞行';
    heading.textContent = completed ? '挑战完成' : result.title ?? '本次挑战未完成';
    retry.textContent = inChallenge ? '再试一次' : '重新飞行';
    change.href = inChallenge && challenge ? challenge.href : homeHref;
    change.textContent = inChallenge ? '选择挑战' : '返回主菜单';
    dialog.dataset.result = completed ? 'success' : 'failure';
    score.hidden = free.hidden = !completed;
    parts.replaceChildren();
    if (completed) {
      score.textContent = `${result.score} / 100${personalBest ? ' · 个人最佳' : ''}`;
      feedback.textContent = result.feedback;
      for (const item of result.components) {
        const row = document.createElement('div');
        const label = document.createElement('dt');
        const value = document.createElement('dd');
        label.textContent = item.name;
        value.textContent = `${item.value} · ${item.points}/${item.max} 分`;
        row.append(label, value);
        parts.append(row);
      }
    } else {
      feedback.textContent = result.failure;
    }
    dialog.showModal();
  };
}
