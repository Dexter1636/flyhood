import type { ChallengeResult } from './challenge';
import { modes, type ChallengeMode } from './config';

export function createChallengeDialog(panel: HTMLElement, mode: ChallengeMode, title: string, changeHref: string,
  actions: { retry: () => void; free: () => void }) {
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
      <a id="result-change">选择挑战</a>
    </div>`;
  const context = dialog.querySelector<HTMLElement>('.flight-dialog-context')!;
  context.textContent = `${title} · ${modes[mode].title}`;
  const heading = dialog.querySelector('h2')!;
  const score = dialog.querySelector<HTMLElement>('.flight-score')!;
  const parts = dialog.querySelector('dl')!;
  const feedback = dialog.querySelector<HTMLElement>('.flight-score-feedback')!;
  const retry = dialog.querySelector<HTMLButtonElement>('#result-retry')!;
  const free = dialog.querySelector<HTMLButtonElement>('#result-free')!;
  dialog.querySelector<HTMLAnchorElement>('#result-change')!.href = changeHref;
  retry.addEventListener('click', () => { dialog.close(); actions.retry(); });
  free.addEventListener('click', () => { dialog.close(); actions.free(); });
  dialog.addEventListener('cancel', event => event.preventDefault());
  panel.append(dialog);

  return (result: ChallengeResult, personalBest = false) => {
    const completed = 'score' in result;
    heading.textContent = completed ? '挑战完成' : '本次挑战未完成';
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
