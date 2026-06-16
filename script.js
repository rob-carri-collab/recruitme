let jobs = [];

let searchForm;
let roleInput;
let jobList;
let resultsSummary;
let status;
let refreshButton;
let lastUpdatedLabel;
let resetButton;
let agentTabs;
let runAgentButton;
let agentOutput;
let selectedJobLabel;

let selectedJobId = null;
let activeAgent = 'search';

function bindDomElements() {
  searchForm = document.getElementById('searchForm');
  roleInput = document.getElementById('roleInput');
  jobList = document.getElementById('jobList');
  resultsSummary = document.getElementById('resultsSummary');
  status = document.getElementById('status');
  refreshButton = document.getElementById('refreshButton');
  lastUpdatedLabel = document.getElementById('lastUpdatedLabel');
  resetButton = document.getElementById('resetButton');
  agentTabs = document.querySelectorAll('.agent-tab');
  runAgentButton = document.getElementById('runAgentButton');
  agentOutput = document.getElementById('agentOutput');
  selectedJobLabel = document.getElementById('selectedJobLabel');
}

function formatLastUpdated(isoString) {
  if (!isoString) return 'Unknown';
  const date = new Date(isoString);
  const today = new Date();
  const isToday = date.toDateString() === today.toDateString();
  const timeStr = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
    timeZoneName: 'short',
  });
  return isToday ? `Today at ${timeStr}` : `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at ${timeStr}`;
}

async function fetchJobs(role = '') {
  const params = new URLSearchParams();
  if (role) params.set('role', role);
  const res = await fetch(`/api/jobs?${params}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to load jobs');
  }
  return res.json();
}

async function initializeApp() {
  try {
    bindDomElements();
    status.textContent = 'Loading live jobs...';
    const data = await fetchJobs();
    jobs = data.jobs;
    renderJobs(jobs);
    resultsSummary.textContent = `Showing ${jobs.length} entry-level sales opportunities in New York City, NY.`;
    status.textContent = 'Showing entry-level tech sales roles across software, SaaS, and emerging tech.';
    lastUpdatedLabel.textContent = `Last updated: ${formatLastUpdated(data.lastUpdated)}`;
  } catch (error) {
    console.error('Failed to initialize app:', error);
    if (status) status.textContent = `Error loading jobs: ${error.message}`;
  }
}

function formatJobCard(job) {
  const logoHtml = job.logo
    ? `<img class="company-logo" src="${job.logo}" alt="${job.company}" onerror="this.style.display='none'" />`
    : `<div class="company-logo-placeholder">${job.company.charAt(0)}</div>`;

  const companyDescHtml = job.companyDesc
    ? `<div class="job-section">
        <p class="section-label">About ${job.company}</p>
        <p class="section-body">${job.companyDesc}</p>
      </div>`
    : '';

  const responsibilitiesHtml = job.responsibilities && job.responsibilities.length
    ? `<div class="job-section">
        <p class="section-label">What you'll do</p>
        <ul class="bullet-list">${job.responsibilities.map(r => `<li>${r}</li>`).join('')}</ul>
      </div>`
    : '';

  return `
    <article class="job-card" data-job-id="${job.id}">
      <div class="job-header">
        <div class="job-header-left">
          ${logoHtml}
          <div>
            <h3>${job.title}</h3>
            <p class="company-name">${job.company}</p>
          </div>
        </div>
        <span class="source-badge">${job.category}</span>
      </div>
      <div class="job-metadata">
        <span class="meta-pill">📍 ${job.location}</span>
        <span class="meta-pill">💼 ${job.type}</span>
        <span class="meta-pill">🕒 ${job.postedDate}</span>
      </div>
      ${companyDescHtml}
      ${responsibilitiesHtml}
      <div class="job-actions">
        <button type="button" class="select-role">Select role</button>
        <a href="${job.url}" target="_blank" rel="noopener noreferrer" class="view-posting">View posting</a>
      </div>
    </article>
  `;
}

function renderJobs(list) {
  if (!list.length) {
    jobList.innerHTML = `
      <div class="empty-state">
        <p>No matching jobs found. Try a broader title like "sales", "SDR", or "account executive".</p>
        <button type="button" id="showAllJobsButton" class="secondary">Show all jobs</button>
      </div>
    `;
    const showAllJobsButton = document.getElementById('showAllJobsButton');
    if (showAllJobsButton) showAllJobsButton.addEventListener('click', resetSearch);
    return;
  }

  jobList.innerHTML = list.map(formatJobCard).join('');

  if (selectedJobId) {
    const selectedCard = jobList.querySelector(`[data-job-id="${selectedJobId}"]`);
    if (selectedCard) selectedCard.classList.add('selected-card');
  }
}

function updateSummary(role, count) {
  const roleText = role ? `for "${role}"` : 'in New York City, NY';
  resultsSummary.textContent = `${count} job${count === 1 ? '' : 's'} found ${roleText}.`;
}

function searchJobs(event) {
  event.preventDefault();
  const roleQuery = roleInput.value.trim();
  const q = roleQuery.toLowerCase();

  const filtered = roleQuery
    ? jobs.filter(job =>
        job.title.toLowerCase().includes(q) ||
        job.category.toLowerCase().includes(q) ||
        job.summary.toLowerCase().includes(q)
      )
    : jobs;

  if (selectedJobId && !filtered.some(job => job.id === selectedJobId)) {
    selectedJobId = null;
    selectedJobLabel.textContent = 'None selected';
    agentOutput.textContent = 'Select a job from the results to run the assistant.';
  }

  renderJobs(filtered);
  updateSummary(roleQuery, filtered.length);
  status.textContent = `Showing ${filtered.length} job${filtered.length === 1 ? '' : 's'}.`;
}

async function refreshNow() {
  try {
    refreshButton.disabled = true;
    refreshButton.textContent = 'Refreshing...';
    status.textContent = 'Fetching latest listings...';
    const roleQuery = roleInput.value.trim();
    const data = await fetchJobs();
    jobs = data.jobs;
    lastUpdatedLabel.textContent = `Last updated: ${formatLastUpdated(data.lastUpdated)}`;

    const q = roleQuery.toLowerCase();
    const filtered = roleQuery
      ? jobs.filter(job =>
          job.title.toLowerCase().includes(q) ||
          job.category.toLowerCase().includes(q) ||
          job.summary.toLowerCase().includes(q)
        )
      : jobs;

    renderJobs(filtered);
    updateSummary(roleQuery, filtered.length);
    status.textContent = `Refreshed — ${filtered.length} job${filtered.length === 1 ? '' : 's'} shown.`;
  } catch (err) {
    status.textContent = 'Refresh failed. Please try again.';
  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = 'Refresh now';
  }
}

async function resetSearch() {
  searchForm.reset();
  selectedJobId = null;
  selectedJobLabel.textContent = 'None selected';
  agentOutput.textContent = 'Choose an agent and select a job to get tailored help.';
  renderJobs(jobs);
  resultsSummary.textContent = `Showing ${jobs.length} entry-level sales opportunities in New York City, NY.`;
  status.textContent = 'Showing entry-level tech sales roles across software, SaaS, and emerging tech.';
}

function selectJob(jobId) {
  selectedJobId = jobId;
  const selectedJob = jobs.find(job => job.id === jobId);
  selectedJobLabel.textContent = selectedJob ? `${selectedJob.title} at ${selectedJob.company}` : 'None selected';
  document.querySelectorAll('.job-card').forEach(card => {
    card.classList.toggle('selected-card', card.dataset.jobId === String(jobId));
  });
}

function getSelectedJob() {
  return jobs.find(job => job.id === selectedJobId);
}

function runAgent() {
  const job = getSelectedJob();
  if (!job) {
    agentOutput.textContent = 'Select a job role first, then choose an assistant to continue.';
    return;
  }

  if (activeAgent === 'search') {
    agentOutput.textContent = `Job Search Agent:\nSearch results for "${job.title}" in ${job.location}.\nSuggested refinement: target similar roles such as "Senior ${job.title}" or explore related opportunities on ${job.category}.`;
  } else if (activeAgent === 'outreach') {
    agentOutput.textContent = `Outreach Assistant:\nHi [Name],\n\nI'm reaching out because I'm excited about the ${job.title} role at ${job.company}. I have a strong interest in sales within the tech space and would love to learn more about your team and this opportunity.\n\nBest regards,\n[Your Name]`;
  } else if (activeAgent === 'interview') {
    agentOutput.textContent = `Interview Coach:\nPrepare to discuss these points for ${job.title} at ${job.company}:\n1. Why you want to start your sales career in tech.\n2. A time you persuaded someone — and what you learned.\n3. What you know about ${job.company} and why it excites you.\n\nSample answer: "I'm drawn to this role because I want to build a career at the intersection of sales and technology, and ${job.company} is exactly the kind of company I want to grow with."`;
  }
}

const appReady = () => {
  agentTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      agentTabs.forEach(button => button.classList.remove('active'));
      tab.classList.add('active');
      activeAgent = tab.dataset.agent;
      agentOutput.textContent = 'Ready to help once a role is selected.';
    });
  });

  jobList.addEventListener('click', event => {
    const selectButton = event.target.closest('.select-role');
    if (!selectButton) return;
    const card = selectButton.closest('.job-card');
    if (!card) return;
    selectJob(card.dataset.jobId);
  });

  runAgentButton.addEventListener('click', runAgent);
  searchForm.addEventListener('submit', searchJobs);
  resetButton.addEventListener('click', resetSearch);
  refreshButton.addEventListener('click', refreshNow);
};

initializeApp().then(appReady);
