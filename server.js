const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
const cron = require('node-cron');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const JSEARCH_API = 'https://jsearch.p.rapidapi.com/search';
const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY;

// Short, broad queries — JSearch matches better with concise terms
const INDUSTRY_QUERIES = [
  'sales development representative New York City',
  'business development representative tech New York City',
  'GTM associate go to market entry level tech New York City',
];

let cachedJobs = [];
let lastUpdated = null;

function formatPostedDate(isoDate) {
  if (!isoDate) return 'Recently';
  const diffDays = Math.floor((Date.now() - new Date(isoDate)) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return '1 day ago';
  if (diffDays < 30) return `${diffDays} days ago`;
  return new Date(isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function toOneSentence(text, max = 130) {
  const first = (text.match(/[^.!?]+[.!?]+/) || [text])[0].trim();
  return first.length > max ? first.slice(0, max).trimEnd() + '...' : first;
}

function truncateBullet(text, max = 100) {
  return text.length > max ? text.slice(0, max).trimEnd() + '...' : text;
}

function parseDescription(text) {
  if (!text) return { companyDesc: '', responsibilities: [] };

  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const isBullet = l => /^[•\-\*]/.test(l);

  const sectionType = l => {
    const s = l.replace(/:$/, '').trim().toLowerCase();
    if (/^(what you.ll|responsibilities|the role|day.to.day|in this role|what you will do)/.test(s)) return 'responsibilities';
    if (l.endsWith(':') && l.length < 60) return 'other';
    return null;
  };

  let section = null;
  const responsibilities = [];
  const nonSectionParas = [];

  for (const line of lines) {
    const type = sectionType(line);
    if (type) { section = type; continue; }

    if (isBullet(line)) {
      const clean = line.replace(/^[•\-\*]\s*/, '').trim();
      if (section === 'responsibilities') responsibilities.push(clean);
    } else if (line.length > 60 && section !== 'responsibilities') {
      nonSectionParas.push(line);
    }
  }

  const boilerplate = /^(location|equal opportunity|discriminat|eeo|we are an|applicants|we provide equal|pursuant|in accordance)/i;
  const bestPara = nonSectionParas.find(p => !boilerplate.test(p)) || nonSectionParas[0] || '';

  return {
    companyDesc: toOneSentence(bestPara),
    responsibilities: responsibilities.slice(0, 3).map(r => truncateBullet(r)),
  };
}

function mapJSearchJob(job) {
  const { companyDesc, responsibilities } = parseDescription(job.job_description);
  const location = [job.job_city, job.job_state].filter(Boolean).join(', ') || 'New York, NY';

  return {
    id: job.job_id,
    title: job.job_title,
    company: job.employer_name,
    logo: job.employer_logo || null,
    location,
    type: job.job_employment_type || 'Full-time',
    category: job.job_publisher || 'Job Board',
    companyDesc,
    responsibilities,
    url: job.job_apply_link || job.job_url,
    postedDate: formatPostedDate(job.job_posted_at_datetime_utc),
  };
}

async function fetchQuery(query) {
  const response = await axios.get(JSEARCH_API, {
    headers: {
      'X-RapidAPI-Key': RAPIDAPI_KEY,
      'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
    },
    params: {
      query,
      page: '1',
      num_pages: '1',
      date_posted: 'all',
    },
  });
  return response.data.data || [];
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function refreshJobs() {
  console.log(`[${new Date().toISOString()}] Refreshing job listings...`);
  try {
    const results = [];
    for (const query of INDUSTRY_QUERIES) {
      results.push(await fetchQuery(query));
      await delay(1500);
    }
    const allJobs = results.flat();

    const seen = new Set();
    const unique = allJobs.filter(job => {
      if (seen.has(job.job_id)) return false;
      seen.add(job.job_id);
      return true;
    });

    cachedJobs = unique.map(mapJSearchJob);
    lastUpdated = new Date();
    console.log(`[${lastUpdated.toISOString()}] Loaded ${cachedJobs.length} jobs.`);
  } catch (err) {
    console.error('Job refresh failed:', err.response?.data || err.message);
  }
}

// Refresh at 8:00 AM and 5:00 PM Eastern Time daily
cron.schedule('0 8 * * *', refreshJobs, { timezone: 'America/New_York' });
cron.schedule('0 17 * * *', refreshJobs, { timezone: 'America/New_York' });

// Load jobs immediately on server start
refreshJobs();

app.get('/api/jobs', (req, res) => {
  const { role } = req.query;
  let jobs = cachedJobs;

  if (role) {
    const q = role.toLowerCase();
    jobs = jobs.filter(job =>
      job.title.toLowerCase().includes(q) ||
      job.category.toLowerCase().includes(q) ||
      job.summary.toLowerCase().includes(q)
    );
  }

  res.json({ jobs, lastUpdated: lastUpdated ? lastUpdated.toISOString() : null });
});

app.listen(PORT, () => {
  console.log(`RecruitMe running on http://localhost:${PORT}`);
});
