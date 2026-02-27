const form = document.getElementById('footprint-form');
const loadingEl = document.getElementById('loading');
const errorEl = document.getElementById('error');
const resultsEl = document.getElementById('results');

function riskClass(level) {
  if (level === 'Low') return 'low';
  if (level === 'Medium') return 'medium';
  return 'high';
}

function renderResults(payload) {
  const socialItems = payload.breakdown.socialProfiles.items
    .map((item) => `<li><strong>${item.site}:</strong> ${item.found ? 'Found' : 'Not found'}</li>`)
    .join('');

  const breachList = payload.breakdown.breaches.items.length
    ? `<ul>${payload.breakdown.breaches.items
        .map((b) => `<li><strong>${b.name}</strong> (${b.breachDate}) — ${b.domain}</li>`)
        .join('')}</ul>`
    : '<p>No known breaches returned (or breach API unavailable).</p>';

  const metadataList = payload.breakdown.metadataIndicators.items.length
    ? `<ul>${payload.breakdown.metadataIndicators.items
        .map((m) => `<li><strong>${m.type}:</strong> ${m.detail}</li>`)
        .join('')}</ul>`
    : '<p>No metadata indicators found.</p>';

  resultsEl.innerHTML = `
    <h2>Results for: ${payload.input}</h2>
    <p class="score">${payload.score}/100</p>
    <p><strong>${payload.tier}</strong></p>
    <p>Privacy risk: <span class="badge ${riskClass(payload.privacyRiskLevel)}">${payload.privacyRiskLevel}</span></p>

    <h3>Signal Breakdown</h3>
    <p><strong>Public social/profile presence:</strong> ${payload.breakdown.socialProfiles.foundCount}</p>
    <ul>${socialItems}</ul>

    <p><strong>Known breaches:</strong> ${payload.breakdown.breaches.count}</p>
    ${payload.breakdown.breaches.note ? `<p><em>${payload.breakdown.breaches.note}</em></p>` : ''}
    ${breachList}

    <p><strong>Metadata indicators:</strong> ${payload.breakdown.metadataIndicators.count}</p>
    ${metadataList}
  `;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const formData = new FormData(form);
  const input = formData.get('identifier')?.toString().trim();

  errorEl.classList.add('hidden');
  resultsEl.classList.add('hidden');

  if (!input) {
    errorEl.textContent = 'Please enter an email or username.';
    errorEl.classList.remove('hidden');
    return;
  }

  loadingEl.classList.remove('hidden');

  try {
    const response = await fetch('/api/check-footprint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }

    renderResults(data);
    resultsEl.classList.remove('hidden');
  } catch (error) {
    errorEl.textContent = error.message;
    errorEl.classList.remove('hidden');
  } finally {
    loadingEl.classList.add('hidden');
  }
});
