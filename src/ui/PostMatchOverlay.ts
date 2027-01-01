import { TEAMS, type MatchSnapshot } from '../types';

export interface PostMatchCallbacks {
  onRematch: () => void;
  onPreGame: () => void;
}

export class PostMatchOverlay {
  private readonly container: HTMLElement;
  private readonly callbacks: PostMatchCallbacks;

  constructor(container: HTMLElement, callbacks: PostMatchCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  render(snapshot: MatchSnapshot): void {
    const teamA = TEAMS[snapshot.teamIndices[0]] ?? TEAMS[0];
    const teamB = TEAMS[snapshot.teamIndices[1]] ?? TEAMS[1];
    const winner =
      snapshot.scores[0] > snapshot.scores[1]
        ? teamA
        : snapshot.scores[1] > snapshot.scores[0]
          ? teamB
          : null;

    // Pick match MVP by goals * 3 + knockdowns
    const mvp = [...snapshot.players].sort(
      (a, b) => b.goals * 3 + b.knockdowns - (a.goals * 3 + a.knockdowns),
    )[0];

    this.container.innerHTML = `
      <div class="postmatch-overlay">
        <section class="postmatch-card" aria-label="Final Match Summary">
          <h2 class="postmatch-title">${winner ? `${winner.name} WIN!` : 'FINAL BUZZER'}</h2>
          <div class="postmatch-scoreline">
            <span style="color: ${teamA.cssAccent}">${teamA.shortName} ${snapshot.scores[0]}</span>
            <span style="color: var(--text-muted)">—</span>
            <span style="color: ${teamB.cssAccent}">${snapshot.scores[1]} ${teamB.shortName}</span>
          </div>
          <div style="font-size: 0.85rem; color: var(--accent-cyan); font-weight: 700; letter-spacing: 0.1em;">
            MATCH MVP: ${mvp ? `${mvp.name} (${mvp.goals}G • ${mvp.knockdowns} KO)` : '—'}
          </div>

          <div class="postmatch-stats">
            <span>${snapshot.stats.knockdowns[0]}</span>
            <span class="postmatch-stat-label">BLITZ KNOCKDOWNS</span>
            <span>${snapshot.stats.knockdowns[1]}</span>

            <span>${snapshot.stats.alleyOops[0]}</span>
            <span class="postmatch-stat-label">ALLEY-OOP VOLLEYS</span>
            <span>${snapshot.stats.alleyOops[1]}</span>

            <span>${snapshot.stats.powerShots[0]}</span>
            <span class="postmatch-stat-label">POWER ROCKETS</span>
            <span>${snapshot.stats.powerShots[1]}</span>

            <span>${snapshot.stats.fireActivations[0]}</span>
            <span class="postmatch-stat-label">ON FIRE STREAKS</span>
            <span>${snapshot.stats.fireActivations[1]}</span>
          </div>

          <div class="postmatch-actions">
            <button type="button" class="arcade-btn arcade-btn--primary" id="btn-rematch">INSTANT REMATCH</button>
            <button type="button" class="arcade-btn" id="btn-pregame">PRE-GAME SCREEN</button>
          </div>
        </section>
      </div>
    `;

    this.container.querySelector('#btn-rematch')?.addEventListener('click', this.callbacks.onRematch);
    this.container.querySelector('#btn-pregame')?.addEventListener('click', this.callbacks.onPreGame);
  }
}
